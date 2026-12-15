import { act, renderHook } from '@testing-library/react';
import type { ScheduleSlotTime, WorkScheduleRule } from '@ordo/shared';
import { describe, expect, it, vi } from 'vitest';
import { askScope } from '../../src/components/recurrence/ask-scope';
import { ActionDeclined } from '../../src/components/feedback/notify';
import { useCalendarEdits, type RoutineOccurrenceRef } from '../../src/features/calendar/hooks/calendar-edits';
import type { GiveUp } from '../../src/hooks/use-group-close';
import { openFormPanel } from '../../src/components/panels/panels';

// « Supprimer » from the panel of a slot or of a routine occurrence (`SlotEditForm`, `RoutineOccurrenceForm`): the
// change of the panel is given up only once the deletion is chosen (`giveUp.chosen`), kept while the question is
// dismissed; a later question declined tells it (`giveUp.declined`).

const update = { mutate: vi.fn() };
const patch = { mutate: vi.fn() };
const deleteOccurrence = { mutate: vi.fn() };

vi.mock('../../src/components/recurrence/ask-scope', () => ({ askScope: vi.fn() }));
vi.mock('../../src/components/recurrence/ask-moved-rule', () => ({ withMovedRuleChoice: vi.fn(() => Promise.resolve({ exceptions: [] })) }));
vi.mock('../../src/features/calendar/api', () => ({ useWorkScheduleMutations: () => ({ update }) }));
vi.mock('../../src/features/routines/api', () => ({ useRoutineMutations: () => ({ changeOccurrence: { mutate: vi.fn() }, deleteOccurrence, patch }) }));
vi.mock('../../src/features/routines/hooks/use-cancel-occurrence', () => ({ useCancelOccurrence: () => ({ cancel: vi.fn(), restore: vi.fn() }) }));
vi.mock('../../src/features/routines/components/RoutineBulkBar', () => ({ useRoutineRowsActions: () => () => ({ remove: vi.fn() }) }));
vi.mock('../../src/features/calendar/hooks/use-delete-schedules', () => ({ useDeleteSchedules: () => vi.fn() }));
vi.mock('../../src/features/calendar/components/CalendarEditForms', () => ({ RoutineOccurrenceForm: () => null, SlotEditForm: () => null }));
vi.mock('../../src/components/panels/panels', async (original) => ({ ...(await original<object>()), openFormPanel: vi.fn(() => () => undefined) }));
// The days a scope question offers: not what these tests look at.
vi.mock('@ordo/shared', async (original) => ({ ...(await original<object>()), scheduleFollowingOffered: () => false, movedScheduleSeries: () => undefined }));
vi.mock('../../src/features/routines/lib/skipped-repetition', () => ({ routineFollowingOffered: () => false, skippedRepetition: () => ({}) }));
vi.mock('../../src/features/time/api', () => ({ fetchLostOnDelete: vi.fn(() => Promise.resolve(undefined)) }));

/** A créneau repeated every week. */
const SCHEDULE = { id: 'schedule', ephemeris: false, startDate: '2026-12-01', endDate: null } as unknown as WorkScheduleRule;
const SLOT = { date: '2026-12-15', start: '09:00', end: '17:00', allDay: false } as ScheduleSlotTime;

/** An occurrence of a routine without a following one to offer. */
const OCCURRENCE = {
  routine: { id: 'routine', label: 'Ménage', firstDate: '2026-12-01', parentId: null, recurrence: null },
  date: '2026-12-15',
  dueDate: '2026-12-15',
  slot: { index: 0, fromTime: null, dueTime: null },
} as unknown as RoutineOccurrenceRef;

/**
 * A change given up, watched.
 * @returns {GiveUp} Give up.
 */
const giveUpSpy = (): GiveUp => ({ chosen: vi.fn(), declined: vi.fn() });

describe('deleting a slot from its panel', () => {
  it('the scope dismissed: nothing given up, the input kept', async () => {
    vi.mocked(askScope).mockResolvedValue(null);
    const giveUp = giveUpSpy();
    const { result } = renderHook(() => useCalendarEdits());
    await act(() => result.current.changeSlot(SCHEDULE, SLOT, null, undefined, giveUp));
    expect(giveUp.chosen).not.toHaveBeenCalled();
    expect(update.mutate).not.toHaveBeenCalled();
  });

  it('the scope chosen: given up once, before the save; its question declined later: told', async () => {
    vi.mocked(askScope).mockResolvedValue('ALL');
    const giveUp = giveUpSpy();
    const { result } = renderHook(() => useCalendarEdits());
    await act(() => result.current.changeSlot(SCHEDULE, SLOT, null, undefined, giveUp));
    expect(giveUp.chosen).toHaveBeenCalledTimes(1);
    expect(update.mutate).toHaveBeenCalledTimes(1);
    expect(vi.mocked(giveUp.chosen).mock.invocationCallOrder[0]).toBeLessThan(update.mutate.mock.invocationCallOrder[0]);
    const { onError } = update.mutate.mock.calls[0][1] as { onError: (error: Error) => void };
    onError(new ActionDeclined());
    expect(giveUp.declined).toHaveBeenCalledTimes(1);
  });
});

describe('deleting a routine occurrence from its panel', () => {
  /**
   * Opens the panel of the occurrence and gives its « Supprimer ».
   * @returns {Promise<(giveUp: GiveUp) => void>} What the panel's « Supprimer » calls.
   */
  const openedDelete = async () => {
    const { result } = renderHook(() => useCalendarEdits());
    await act(() => result.current.openRoutine(OCCURRENCE, null));
    const element = vi.mocked(openFormPanel).mock.calls[0][1](() => undefined) as { props: { onDelete: (giveUp: GiveUp) => void } };
    return element.props.onDelete;
  };

  it('the scope dismissed: nothing given up, the input kept', async () => {
    vi.mocked(askScope).mockResolvedValue(null);
    const giveUp = giveUpSpy();
    const onDelete = await openedDelete();
    await act(async () => onDelete(giveUp));
    expect(giveUp.chosen).not.toHaveBeenCalled();
    expect(patch.mutate).not.toHaveBeenCalled();
  });

  it('this occurrence chosen: given up once; its question declined later: told', async () => {
    vi.mocked(askScope).mockResolvedValue('THIS');
    const giveUp = giveUpSpy();
    const onDelete = await openedDelete();
    await act(async () => onDelete(giveUp));
    expect(giveUp.chosen).toHaveBeenCalledTimes(1);
    expect(patch.mutate).toHaveBeenCalledTimes(1);
    const { onError } = patch.mutate.mock.calls[0][1] as { onError: (error: Error) => void };
    onError(new ActionDeclined());
    expect(giveUp.declined).toHaveBeenCalledTimes(1);
  });
});
