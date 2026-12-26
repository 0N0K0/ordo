import { beforeEach, describe, expect, it } from 'vitest';
import { eventRings, routineRings } from '@ordo/shared';
import { eventOccurrences, setEventCalledOff } from '../src/services/calendar/calendar-events';
import { remindedRoutine, reminderOccurrences, setRoutineDone } from '../src/services/routines/routines';
import { loadScheduleContext } from '../src/services/routines/routine-occurrences';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { calendarEventFactory, parisAt, routineFactory, rule } from '../prisma/fixtures/factories';
import { freezeAt, freshWorkspace, routineWithChecks } from './database';

// Next reminders (`docs/business-rules/activities/alarms.md`, « Rappels des tâches, routines et évènements »): the
// occurrences the API gives (`eventOccurrences`, `reminderOccurrences`) and the instants the shared bricks ring them at,
// the same for the app and the server (`eventRings`, `routineRings`).

let workspace: WorkspaceScope;

/**
 * Occurrences a routine's reminders ring for, read as the services read them (its row, its ticks, the schedules).
 * @param {string} id Routine.
 * @returns {Promise<ReturnType<typeof reminderOccurrences>>} Occurrences.
 */
const remindedOccurrences = (id: string) => runInWorkspace(workspace, async () => reminderOccurrences(await routineWithChecks(id), await loadScheduleContext()));

/**
 * Instants the reminders of a routine ring at, as the app and the server plan them (`remindedRoutine`, `routineRings`).
 * @param {string} id Routine.
 * @returns {Promise<string[]>} Instants (ISO).
 */
const routineRingTimes = (id: string) =>
  runInWorkspace(workspace, async () => routineRings([remindedRoutine(await routineWithChecks(id), await loadScheduleContext())]).map((ring) => ring.at.toISOString()));

/**
 * Creates a routine of the test, in its workspace.
 * @param {Parameters<typeof routineFactory.create>[0]} input Fields given.
 * @returns {Promise<string>} Routine id.
 */
const routine = async (input: Parameters<typeof routineFactory.create>[0]) => (await runInWorkspace(workspace, () => routineFactory.create(input))).id;

/** Every day from Monday 2 November 2026, 08:00–09:00, reminded 15 minutes before. */
const MORNING = { label: 'Relever le courrier', startDate: '2026-11-02', moments: [{ fromTime: '08:00', dueTime: '09:00' }], reminders: [{ before: 15 }] };

beforeEach(async () => {
  // Tuesday 3 November 2026, 07:00.
  freezeAt(parisAt('2026-11-03', 7));
  workspace = await freshWorkspace();
});

describe('rappels des évènements', () => {
  it('rings 10 minutes before each occurrence, never a cancelled one', async () => {
    const { id } = await runInWorkspace(workspace, () =>
      calendarEventFactory.create({
        label: 'Point équipe',
        startDate: '2026-11-02',
        startTime: '09:30',
        endDate: '2026-11-02',
        endTime: '10:00',
        recurrence: rule({ weekdays: [1] }),
        reminders: [{ before: 10 }],
      }),
    );
    await runInWorkspace(workspace, () => setEventCalledOff(id, 'THIS', '2026-11-09', true));
    const rings = eventRings(await runInWorkspace(workspace, () => eventOccurrences('2026-11-02', '2026-11-22')));
    expect(rings.map((ring) => ring.at.toISOString())).toEqual([parisAt('2026-11-02', 9, 20), parisAt('2026-11-16', 9, 20)].map((at) => at.toISOString()));
  });
});

describe('rappels des routines', () => {
  it('gives the current occurrence and the next one, with their times not ticked', async () => {
    const id = await routine(MORNING);
    const occurrences = await remindedOccurrences(id);
    expect(occurrences.map((occurrence) => occurrence.date)).toEqual(['2026-11-03', '2026-11-04']);
    expect(occurrences[0].slots).toEqual([{ slot: 0, fromTime: '08:00', dueTime: '09:00' }]);
    expect(await routineRingTimes(id)).toEqual([parisAt('2026-11-03', 7, 45), parisAt('2026-11-04', 7, 45)].map((at) => at.toISOString()));
  });

  it('no longer rings an occurrence once done', async () => {
    const id = await routine(MORNING);
    await runInWorkspace(workspace, () => setRoutineDone(id, true, '2026-11-03', 0, parisAt('2026-11-03', 6, 50)));
    expect((await remindedOccurrences(id)).map((occurrence) => occurrence.date)).not.toContain('2026-11-03');
  });

  it('rings nothing for an occurrence without a time of the day it must do (only optional ones possible)', async () => {
    // Every day, the morning required on Mondays only, the evening optional: Tuesday and Wednesday have the evening alone.
    const id = await routine({ ...MORNING, moments: [{ fromTime: '08:00', dueTime: '09:00', onWeekdays: [1] }, { fromTime: '18:00', dueTime: '19:00', optional: true }] });
    expect(await remindedOccurrences(id)).toEqual([]);
    expect(await routineRingTimes(id)).toEqual([]);
  });

  it('never rings an optional time of the day, even with a required one not ticked', async () => {
    // Every day, the morning required, the evening optional: only the morning rings.
    const id = await routine({ ...MORNING, moments: [{ fromTime: '08:00', dueTime: '09:00' }, { fromTime: '18:00', dueTime: '19:00', optional: true }] });
    const occurrences = await remindedOccurrences(id);
    expect(occurrences.map((occurrence) => occurrence.date)).toEqual(['2026-11-03', '2026-11-04']);
    expect(occurrences[0].slots).toEqual([{ slot: 0, fromTime: '08:00', dueTime: '09:00' }]);
    expect(await routineRingTimes(id)).toEqual([parisAt('2026-11-03', 7, 45), parisAt('2026-11-04', 7, 45)].map((at) => at.toISOString()));
  });

  it('counts its reminders from the opening from the first day a required time is allowed, and ticks a required one', async () => {
    // Due on Sundays, open 4 days before: the optional moment every day, the required one on Saturday only.
    const id = await routine({
      label: 'Courses',
      startDate: '2026-11-01',
      recurrence: rule({ weekdays: [7] }),
      opensOn: { mode: 'BEFORE', days: 4 },
      moments: [{ fromTime: '10:00', dueTime: '11:00', optional: true }, { fromTime: '10:00', dueTime: '11:00', onWeekdays: [6] }],
      reminders: [{ before: null, at: '09:00', days: null }],
    });
    const sunday = (await remindedOccurrences(id)).find((occurrence) => occurrence.date === '2026-11-08');
    expect(sunday).toMatchObject({ day: '2026-11-04', firstDay: '2026-11-07' });
    const rings = await runInWorkspace(workspace, async () => routineRings([remindedRoutine(await routineWithChecks(id), await loadScheduleContext())]));
    const atNine = rings.filter((ring) => ring.at.toISOString() === parisAt('2026-11-07', 9).toISOString());
    expect(atNine.map((ring) => ring.slot)).toEqual([1]);
  });

  it('rings nothing for a routine that has sub-routines: each sub-routine rings its own', async () => {
    const parent = await routine({ ...MORNING, label: 'Rituel du matin' });
    const child = await routine({ ...MORNING, label: 'Ouvrir les volets', parentId: parent, inheritedFields: ['START_DATE', 'RECURRENCE', 'CASES', 'MOMENTS', 'EXCEPTIONS'] });
    expect(await remindedOccurrences(parent)).toEqual([]);
    expect((await remindedOccurrences(child)).map((occurrence) => occurrence.date)).toEqual(['2026-11-03', '2026-11-04']);
  });
});
