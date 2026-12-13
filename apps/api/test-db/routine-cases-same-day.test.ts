import { beforeEach, describe, expect, it } from 'vitest';
import { formatDay, twoDigits, type RoutineCaseInput } from '@ordo/shared';
import { prisma } from '../src/db';
import { changeRoutineOccurrence, createRoutine, moveRoutineOccurrence, occurrencesOf, patchRoutine, setRoutineDone, slotsOf } from '../src/services/routines/routines';
import { loadScheduleContext, storedCases, storedRoutineExceptions } from '../src/services/routines/routine-occurrences';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { parisAt, routineFactory, rule } from '../prisma/fixtures/factories';
import { freezeAt, freshWorkspace, routineWithChecks } from './database';

// Several cases due the same day (`docs/business-rules/activities/routines.md`, « Occurrence »): the occurrence of that
// day has the moments of each, the first case's first, each ticked apart by its rank; and the « Ouverture » limit
// checked on the « quand » a sub-routine follows (« Ouverture »).

let workspace: WorkspaceScope;

/**
 * Daily case with one moment.
 * @param {string} fromTime Start of its moment.
 * @param {string} dueTime End of its moment.
 * @returns {RoutineCaseInput} Case.
 */
const dailyCase = (fromTime: string, dueTime: string): RoutineCaseInput => ({
  from: null,
  recurrence: rule({ frequency: 'DAILY' }),
  slots: [{ fromTime, dueTime, optional: false }],
  condition: null,
  opens: null,
});

/**
 * A routine every day, at lunch and at dinner, from Tuesday 1 December 2026: two daily cases.
 * @returns {Promise<string>} Routine id.
 */
const meals = async () =>
  (await runInWorkspace(workspace, () => routineFactory.create({ label: 'Pilulier', startDate: '2026-12-01', cases: [dailyCase('12:00', '14:00'), dailyCase('19:00', '21:00')] }))).id;

/**
 * Moments of an occurrence and current occurrence of a routine, as the services read them.
 * @param {string} id Routine.
 * @param {string} date Occurrence.
 * @returns {Promise<{ hours: [string | null, string | null, boolean][], current: string | null }>} Hours of each moment with its tick, current occurrence.
 */
const read = (id: string, date: string) =>
  runInWorkspace(workspace, async () => {
    const [routine, schedules] = await Promise.all([routineWithChecks(id), loadScheduleContext()]);
    const ticked = new Set(routine.checks.filter((check) => formatDay(check.date) === date).map((check) => check.slot));
    return {
      hours: slotsOf(routine, date, schedules).map((slot, index): [string | null, string | null, boolean] => [slot.fromTime, slot.dueTime, ticked.has(index)]),
      current: occurrencesOf(routine, undefined, schedules).current,
    };
  });

beforeEach(async () => {
  freezeAt(parisAt('2026-12-09', 21, 30));
  workspace = await freshWorkspace();
});

describe('plusieurs cas dus le même jour', () => {
  it('gives the occurrence of the day the moments of both cases, lunch first', async () => {
    const id = await meals();
    expect(await read(id, '2026-12-09')).toEqual({
      hours: [
        ['12:00', '14:00', false],
        ['19:00', '21:00', false],
      ],
      current: '2026-12-09',
    });
  });

  it('ticks the dinner by its rank (1): the day stays to do until lunch is ticked too', async () => {
    const id = await meals();
    await runInWorkspace(workspace, () => setRoutineDone(id, true, '2026-12-09', 1, parisAt('2026-12-09', 20)));
    const checks = await runInWorkspace(workspace, () => prisma.routineCheck.findMany({ where: { routineId: id } }));
    expect(checks.map((check) => [formatDay(check.date), check.slot])).toEqual([['2026-12-09', 1]]);
    expect((await read(id, '2026-12-09')).hours.map(([, , done]) => done)).toEqual([false, true]);
    await runInWorkspace(workspace, () => setRoutineDone(id, true, '2026-12-09', 0, parisAt('2026-12-09', 13)));
    expect((await read(id, '2026-12-09')).hours.map(([, , done]) => done)).toEqual([true, true]);
  });

  it('keeps the ticks of a routine of one case: its moments keep their ranks once a second case is added', async () => {
    const id = (await runInWorkspace(workspace, () => routineFactory.create({ label: 'Pilulier', startDate: '2026-12-01', cases: [dailyCase('12:00', '14:00')] }))).id;
    await runInWorkspace(workspace, () => setRoutineDone(id, true, '2026-12-09', 0, parisAt('2026-12-09', 13)));
    await runInWorkspace(workspace, () => patchRoutine(id, { cases: [dailyCase('12:00', '14:00'), dailyCase('19:00', '21:00')] }));
    expect((await read(id, '2026-12-09')).hours).toEqual([
      ['12:00', '14:00', true],
      ['19:00', '21:00', false],
    ]);
  });
});

describe('limite de l’« Ouverture » d’une sous-routine', () => {
  /**
   * A parent every Sunday, opened the day before.
   * @returns {Promise<string>} Routine id.
   */
  const weeklyParent = async () =>
    (await runInWorkspace(workspace, () => routineFactory.create({ label: 'Courses', startDate: '2026-12-01', recurrence: rule({ weekdays: [7] }), opensOn: { mode: 'BEFORE', days: 1 } }))).id;

  it('refuses an own daily rule under the « Ouverture » of the day before it inherits', async () => {
    const parentId = await weeklyParent();
    await expect(
      runInWorkspace(workspace, () =>
        createRoutine({ label: 'Liste', description: null, categoryIds: [], parentId, startDate: '2026-12-01', recurrence: rule({ frequency: 'DAILY' }), projectId: null, assigneeIds: [], requiredIds: [], relatedIds: [], links: [], deadTimes: [], inheritedFields: ['OPENS_ON'] }),
      ),
    ).rejects.toThrow(/ouverte/);
  });

  it('accepts its rule when it inherits it with the « Ouverture » (checked on its parent)', async () => {
    const parentId = await weeklyParent();
    const child = await runInWorkspace(workspace, () =>
      createRoutine({ label: 'Liste', description: null, categoryIds: [], parentId, startDate: '2026-12-01', recurrence: rule({ weekdays: [7] }), projectId: null, assigneeIds: [], requiredIds: [], relatedIds: [], links: [], deadTimes: [], inheritedFields: ['OPENS_ON', 'RECURRENCE'] }),
    );
    expect(child.id).toBeTruthy();
  });
});

describe('une occurrence due par plusieurs cas changée depuis l’agenda', () => {
  /**
   * Case every Wednesday from Wednesday 4 November 2026, with some moments.
   * @param {[string, string][]} hours Start and end of each moment.
   * @returns {RoutineCaseInput} Case.
   */
  const wednesdays = (hours: [string, string][]): RoutineCaseInput => ({
    from: null,
    recurrence: rule({ weekdays: [3] }),
    slots: hours.map(([fromTime, dueTime]) => ({ fromTime, dueTime, optional: false })),
    condition: null,
    opens: null,
  });

  /**
   * A routine every Wednesday at lunch and at dinner: two weekly cases.
   * @param {[string, string][]} [lunch] Moments of the lunch case. Optional. Default = one, 12:00–14:00.
   * @param {[string, string][]} [dinner] Moments of the dinner case. Optional. Default = one, 19:00–21:00.
   * @returns {Promise<string>} Routine id.
   */
  const wednesdayMeals = async (lunch: [string, string][] = [['12:00', '14:00']], dinner: [string, string][] = [['19:00', '21:00']]) =>
    (await runInWorkspace(workspace, () => routineFactory.create({ label: 'Repas', startDate: '2026-11-04', cases: [wednesdays(lunch), wednesdays(dinner)] }))).id;

  /**
   * The routine as stored.
   * @param {string} id Routine.
   * @returns {Promise<{ cases: ReturnType<typeof storedCases>, exceptions: ReturnType<typeof storedRoutineExceptions> }>} Its cases and exceptions read.
   */
  const stored = async (id: string) => {
    const routine = await runInWorkspace(workspace, () => prisma.routine.findUniqueOrThrow({ where: { id } }));
    return { cases: storedCases(routine), exceptions: storedRoutineExceptions(routine.exceptions) };
  };

  beforeEach(() => freezeAt(parisAt('2026-12-08', 8)));

  it('« Toutes »: only the dinner case (the moment moved) moves to Thursday, with its new hours; the lunch case stays', async () => {
    const id = await wednesdayMeals();
    await runInWorkspace(workspace, () => changeRoutineOccurrence(id, '2026-12-09', 'ALL', '2026-12-10', 1, { fromTime: '20:00', dueTime: '20:30' }, true));
    const { cases } = await stored(id);
    expect(cases.map((item) => [item.recurrence.weekdays, item.slots.map((slot) => [slot.fromTime, slot.dueTime])])).toEqual([
      [[3], [['12:00', '14:00']]],
      [[4], [['20:00', '20:30']]],
    ]);
  });

  it('« Celle-ci et les suivantes »: only the dinner case is cut before it and goes on from Thursday', async () => {
    const id = await wednesdayMeals();
    await runInWorkspace(workspace, () => changeRoutineOccurrence(id, '2026-12-09', 'FOLLOWING', '2026-12-10', 1, { fromTime: '20:00', dueTime: '20:30' }, true));
    const { cases } = await stored(id);
    expect(cases.map((item) => [item.recurrence.weekdays, item.slots.map((slot) => slot.fromTime)])).toEqual([
      [[3], ['12:00']],
      [[3], ['19:00']],
      [[4], ['20:00']],
    ]);
  });

  it('the dinner moved « Toutes » or « Celle-ci et les suivantes »: the lunch keeps its changed hours and its cancelled day', async () => {
    for (const scope of ['ALL', 'FOLLOWING'] as const) {
      const id = (
        await runInWorkspace(workspace, () =>
          routineFactory.create({
            label: 'Repas',
            startDate: '2026-11-04',
            cases: [wednesdays([['12:00', '14:00']]), wednesdays([['19:00', '21:00']])],
            exceptions: [
              { date: '2026-12-16', kind: 'MOVED', times: [{ fromTime: '12:30', dueTime: '13:30' }, { fromTime: '20:00', dueTime: '20:30' }] },
              { date: '2026-12-23', kind: 'CANCELLED', times: null },
            ],
          }),
        )
      ).id;
      await runInWorkspace(workspace, () => changeRoutineOccurrence(id, '2026-12-09', scope, '2026-12-10', 1, { fromTime: '20:00', dueTime: '20:30' }, true));
      expect((await stored(id)).exceptions.map(({ date, kind, times }) => ({ date, kind, times }))).toEqual([
        { date: '2026-12-16', kind: 'MOVED', times: [{ fromTime: '12:30', dueTime: '13:30' }] },
        { date: '2026-12-23', kind: 'CANCELLED', times: null },
      ]);
    }
  });

  it('« Toutes » refused when a past shared day is ticked (its ranks would change meaning); « Celle-ci et les suivantes » accepted', async () => {
    const id = await wednesdayMeals();
    await runInWorkspace(workspace, () => setRoutineDone(id, true, '2026-12-02', 1, parisAt('2026-12-02', 20)));
    await expect(runInWorkspace(workspace, () => changeRoutineOccurrence(id, '2026-12-09', 'ALL', '2026-12-10', 1, { fromTime: '20:00', dueTime: '20:30' }, true))).rejects.toThrow(
      'Des occurrences passées sont déjà cochées : utilisez « Celle-ci et les suivantes ».',
    );
    await expect(runInWorkspace(workspace, () => changeRoutineOccurrence(id, '2026-12-09', 'FOLLOWING', '2026-12-10', 1, { fromTime: '20:00', dueTime: '20:30' }, true))).resolves.toEqual({ date: '2026-12-10', slot: 0 });
  });

  it('« Toutes » refused for an occurrence moved alone then ticked on its new day (read on the day of its rule)', async () => {
    const id = await wednesdayMeals();
    // Wednesday 2 December moved alone to Friday 4, its dinner ticked there.
    await runInWorkspace(workspace, () => moveRoutineOccurrence(id, '2026-12-02', '2026-12-04'));
    await runInWorkspace(workspace, () => setRoutineDone(id, true, '2026-12-04', 1, parisAt('2026-12-04', 20)));
    await expect(runInWorkspace(workspace, () => changeRoutineOccurrence(id, '2026-12-09', 'ALL', '2026-12-10', 1, { fromTime: '20:00', dueTime: '20:30' }, true))).rejects.toThrow(
      'Des occurrences passées sont déjà cochées : utilisez « Celle-ci et les suivantes ».',
    );
  });

  it('« Celle-ci et les suivantes » refused when a following shared occurrence is ticked (a late one moved)', async () => {
    freezeAt(parisAt('2026-12-17', 8));
    const id = await wednesdayMeals();
    await runInWorkspace(workspace, () => setRoutineDone(id, true, '2026-12-16', 1, parisAt('2026-12-16', 20)));
    await expect(runInWorkspace(workspace, () => changeRoutineOccurrence(id, '2026-12-09', 'FOLLOWING', '2026-12-10', 1, { fromTime: '20:00', dueTime: '20:30' }, true))).rejects.toThrow(
      'Des occurrences suivantes sont déjà cochées : déplacez-les d’abord une à une.',
    );
  });

  it('the panel follows the moment moved: its new day and its rank there', async () => {
    const id = await wednesdayMeals();
    await expect(runInWorkspace(workspace, () => changeRoutineOccurrence(id, '2026-12-09', 'ALL', '2026-12-10', 1, { fromTime: '20:00', dueTime: '20:30' }, true))).resolves.toEqual({ date: '2026-12-10', slot: 0 });
  });

  it('« Celle-ci et les suivantes » to an earlier day reads the ticks from that day (a lunch ticked on Tuesday the dinner joins)', async () => {
    freezeAt(parisAt('2026-12-08', 21));
    const id = (
      await runInWorkspace(workspace, () =>
        routineFactory.create({ label: 'Repas', startDate: '2026-11-04', cases: [{ ...wednesdays([['12:00', '14:00']]), recurrence: rule({ frequency: 'DAILY' }) }, wednesdays([['19:00', '21:00']])] }),
      )
    ).id;
    await runInWorkspace(workspace, () => setRoutineDone(id, true, '2026-12-08', 0, parisAt('2026-12-08', 13)));
    await expect(runInWorkspace(workspace, () => changeRoutineOccurrence(id, '2026-12-09', 'FOLLOWING', '2026-12-08', 1, { fromTime: '20:00', dueTime: '20:30' }, true))).rejects.toThrow(
      'Des occurrences suivantes sont déjà cochées : déplacez-les d’abord une à une.',
    );
  });

  it('« Celle-ci » merged into the occurrence of its new day: no moment to follow (slot null)', async () => {
    const id = await wednesdayMeals();
    await expect(runInWorkspace(workspace, () => changeRoutineOccurrence(id, '2026-12-09', 'THIS', '2026-12-16', 1, { fromTime: '19:00', dueTime: '21:00' }, false, 'MERGE'))).resolves.toMatchObject({
      slot: null,
    });
  });

  it('a case moved alone: the comment of the day stays there while the other case is still due on it', async () => {
    const id = await wednesdayMeals();
    await runInWorkspace(workspace, () => prisma.comment.create({ data: { body: 'Note', routineId: id, occurrenceDate: new Date('2026-12-09T00:00:00Z') } }));
    await runInWorkspace(workspace, () => changeRoutineOccurrence(id, '2026-12-09', 'ALL', '2026-12-10', 1, { fromTime: '20:00', dueTime: '20:30' }, true));
    const comments = await runInWorkspace(workspace, () => prisma.comment.findMany({ where: { routineId: id } }));
    expect(comments.map((comment) => formatDay(comment.occurrenceDate!))).toEqual(['2026-12-09']);
  });

  it('« Celle-ci » with 12 moments (two cases of 6): the exception keeps the times of the 12th, readable', async () => {
    const six = (base: number): [string, string][] => Array.from({ length: 6 }, (_, index) => [`${twoDigits(base + index)}:00`, `${twoDigits(base + index)}:30`]);
    const id = await wednesdayMeals(six(8), six(14));
    // The 12th, 19:00–19:30, put an hour later.
    await runInWorkspace(workspace, () => changeRoutineOccurrence(id, '2026-12-09', 'THIS', '2026-12-09', 11, { fromTime: '20:00', dueTime: '20:30' }));
    const { exceptions } = await stored(id);
    expect(exceptions).toHaveLength(1);
    expect(exceptions[0].times).toHaveLength(12);
    expect(exceptions[0].times?.[11]).toEqual({ fromTime: '20:00', dueTime: '20:30' });
    // The first moment changed alone: the times written stop at it.
    await runInWorkspace(workspace, () => changeRoutineOccurrence(id, '2026-12-16', 'THIS', '2026-12-16', 0, { fromTime: '07:00', dueTime: '07:30' }));
    expect((await stored(id)).exceptions.find((move) => move.date === '2026-12-16')?.times).toEqual([{ fromTime: '07:00', dueTime: '07:30' }]);
  });
});
