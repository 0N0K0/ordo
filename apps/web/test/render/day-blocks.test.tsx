import { act, render } from '@testing-library/react';
import { periodBlocks, type DayBlock, type PeriodBlocks } from '@ordo/shared';
import { useEffect } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { DayBlocksProvider } from '../../src/features/calendar/components/DayBlocksProvider';
import { useDayBlocks, type DayBlocksData } from '../../src/features/calendar/hooks/use-day-blocks';
import { dayBlockRoutines } from '../../src/features/calendar/lib/day-block-items';
import { useRoutineOccurrences } from '../../src/features/routines/api';
import { useCalendarEvents } from '../../src/features/calendar/api';

// The days ahead placed once for the whole app (`DayBlocksProvider`, `useDaysAheadSource`) and read by each screen
// (`useDayBlocks`): one computation shared by every reader, none without a reader; a period out of the days ahead read
// apart, its occurrences and events merged with theirs (each once); while a new placement waits for what it reads, the
// last one with everything loaded stays.

/**
 * What the test reads from: the occurrences and events of each range (none: loading), the context of the tasks (a new
 * one: the tasks changed), the tasks looking for a day (one up to the 18th), no slot nor routine.
 */
const fixtures = vi.hoisted(() => ({
  occurrences: new Map<string, unknown[]>(),
  events: new Map<string, unknown[]>(),
  taskContext: { tasks: [] as unknown[], priorities: [], meId: 'me' },
  tasks: [{ id: 'report', days: [{ day: '2026-12-16' }, { day: '2026-12-18' }] }] as { id: string; days: { day: string }[] }[],
  slotsOn: () => [],
  routines: { routines: [] },
}));

vi.mock('../../src/hooks/use-now', () => ({ useNow: () => Date.parse('2026-12-16T09:00:00Z') }));
vi.mock('../../src/features/tasks/hooks/use-task-context', () => ({ useTaskContext: () => ({ context: fixtures.taskContext }) }));
vi.mock('../../src/features/calendar/hooks/use-slot-rules', () => ({ useSlotRules: () => ({ slotsOn: fixtures.slotsOn }) }));
vi.mock('../../src/features/routines/api', () => ({
  useRoutinesData: () => ({ data: fixtures.routines, isError: false }),
  useRoutineOccurrences: vi.fn((range: { from: string; to: string } | null) => ({ data: range ? fixtures.occurrences.get(`${range.from}/${range.to}`) : undefined, isError: false })),
}));
vi.mock('../../src/features/calendar/api', () => ({
  useCalendarEvents: vi.fn((range: { from: string; to: string } | null) => ({ data: range ? fixtures.events.get(`${range.from}/${range.to}`) : undefined, isPlaceholderData: false, isError: false })),
}));
// The days of the tasks and the entries of the routines: what the test gives them.
vi.mock('../../src/features/calendar/lib/day-block-items', async (original) => ({
  ...(await original<object>()),
  dayBlockTasks: vi.fn(() => fixtures.tasks),
  dayBlockRoutines: vi.fn(() => []),
}));
// The placement: one block per task, on its last day, counted.
vi.mock('@ordo/shared', async (original) => ({
  ...(await original<object>()),
  periodBlocks: vi.fn(
    (_entries: unknown, _options: unknown, tasks: readonly { id: string; days: { day: string }[] }[]): PeriodBlocks => ({
      byDay: new Map(tasks.map((task) => [task.days[task.days.length - 1].day, new Map([[task.id, { key: task.id } as unknown as DayBlock]])])),
      taskDays: new Map(tasks.map((task) => [task.id, task.days[task.days.length - 1].day])),
      unplaced: new Set<string>(),
    }),
  ),
}));

/** Days ahead read for the task up to the 18th: from the day before today. */
const AHEAD = '2026-12-15/2026-12-18';

/**
 * A screen reading the blocks of a period, its last reading kept.
 * @param {{ period: { from: string, to: string } | null, seenRef: { current: DayBlocksData | null } }} props Period, what it read.
 * @returns {null} Nothing shown.
 */
function Reader({ period, seenRef }: { period: { from: string; to: string } | null; seenRef: { current: DayBlocksData | null } }) {
  const read = useDayBlocks(period);
  useEffect(() => {
    seenRef.current = read;
  });
  return null;
}

/**
 * Lets the deferred computations run.
 * @returns {Promise<void>} Once run.
 */
const settle = () => act(() => new Promise((done) => setTimeout(done, 0)));

describe('the days ahead placed once for the whole app', () => {
  it('placed once for two screens, not without a screen', async () => {
    fixtures.occurrences.set(AHEAD, []);
    fixtures.events.set('2026-12-15/2026-12-19', []);
    const first = { current: null as DayBlocksData | null };
    const second = { current: null as DayBlocksData | null };
    const { rerender } = render(<DayBlocksProvider>{null}</DayBlocksProvider>);
    await settle();
    expect(periodBlocks).not.toHaveBeenCalled();
    rerender(
      <DayBlocksProvider>
        <Reader period={null} seenRef={first} />
        <Reader period={null} seenRef={second} />
      </DayBlocksProvider>,
    );
    await settle();
    expect(vi.mocked(periodBlocks).mock.calls.length).toBe(1);
    expect(first.current?.taskDays.get('report')).toBe('2026-12-18');
    expect(second.current?.blocks).toBe(first.current?.blocks);
  });

  it('a period out of the days ahead read apart, its occurrences and events merged with theirs, each once', async () => {
    fixtures.occurrences.set(AHEAD, [{ routineId: 'walk', date: '2026-12-16' }]);
    fixtures.events.set('2026-12-15/2026-12-19', [{ key: 'meeting' }]);
    // The week of the 21st, from its day before.
    fixtures.occurrences.set('2026-12-20/2026-12-27', [{ routineId: 'walk', date: '2026-12-16' }, { routineId: 'walk', date: '2026-12-21' }]);
    fixtures.events.set('2026-12-20/2026-12-28', [{ key: 'meeting' }, { key: 'dentist' }]);
    const seen = { current: null as DayBlocksData | null };
    render(
      <DayBlocksProvider>
        <Reader period={{ from: '2026-12-21', to: '2026-12-27' }} seenRef={seen} />
      </DayBlocksProvider>,
    );
    await settle();
    await settle();
    expect(useRoutineOccurrences).toHaveBeenCalledWith({ from: '2026-12-20', to: '2026-12-27', doneInPeriod: true });
    const merged = vi.mocked(dayBlockRoutines).mock.calls.at(-1)?.[0].occurrences.map((occurrence) => `${occurrence.routineId} ${occurrence.date}`);
    expect(merged).toEqual(['walk 2026-12-16', 'walk 2026-12-21']);
    const events = (vi.mocked(periodBlocks).mock.calls.at(-1)?.[1] as unknown as { events: { key: string }[] }).events.map((event) => event.key);
    expect(events).toEqual(['meeting', 'dentist']);
    // The loads of the period, once everything is loaded.
    expect(seen.current?.loads.size).toBe(7);
  });

  it('while a new placement waits for what it reads, the last one loaded stays', async () => {
    fixtures.occurrences.set(AHEAD, []);
    fixtures.events.set('2026-12-15/2026-12-19', []);
    const seen = { current: null as DayBlocksData | null };
    const view = (
      <DayBlocksProvider>
        <Reader period={null} seenRef={seen} />
      </DayBlocksProvider>
    );
    const { rerender } = render(view);
    await settle();
    expect(seen.current?.taskDays.get('report')).toBe('2026-12-18');
    // A task up to the 20th: the days to the 20th not loaded yet.
    fixtures.tasks = [{ id: 'audit', days: [{ day: '2026-12-20' }] }];
    fixtures.taskContext = { ...fixtures.taskContext, tasks: [] };
    rerender(
      <DayBlocksProvider>
        <Reader period={null} seenRef={{ current: null }} />
        <Reader period={null} seenRef={seen} />
      </DayBlocksProvider>,
    );
    await settle();
    expect(useCalendarEvents).toHaveBeenCalledWith({ from: '2026-12-15', to: '2026-12-21' });
    expect([seen.current?.taskDays.get('report'), seen.current?.taskDays.get('audit')]).toEqual(['2026-12-18', undefined]);
  });
});
