import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/db';
import { changeRoutineOccurrence, moveRoutineOccurrence, occurrencesBetween, removeRoutineException, setRoutineDone } from '../src/services/routines/routines';
import { loadScheduleContext, storedRoutineExceptions } from '../src/services/routines/routine-occurrences';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { parisAt, routineFactory, rule } from '../prisma/fixtures/factories';
import { freezeAt, freshWorkspace, routineWithChecks } from './database';

// Occurrences of a routine moved (`docs/business-rules/activities/routines.md`, « Exceptions et déplacements »): an
// exception in its `exceptions`, the occurrence identified by its new day (or by the day of its rule when kept apart).

let workspace: WorkspaceScope;
let id: string;

/**
 * Occurrences of the routine between two days, by the days that identify them, as the services read them.
 * @param {string} from First day.
 * @param {string} to Last day.
 * @returns {Promise<string[]>} Days.
 */
const between = (from: string, to: string) => runInWorkspace(workspace, async () => occurrencesBetween(await routineWithChecks(id), from, to, await loadScheduleContext()));

/**
 * Exceptions of the routine as stored.
 * @returns {Promise<ReturnType<typeof storedRoutineExceptions>>} Exceptions.
 */
const exceptions = async () => storedRoutineExceptions((await runInWorkspace(workspace, () => prisma.routine.findUniqueOrThrow({ where: { id } }))).exceptions);

beforeEach(async () => {
  freezeAt(parisAt('2026-11-02', 8));
  workspace = await freshWorkspace();
  // Watering the plants every Monday, 09:00–10:00, from Monday 2 November 2026.
  id = (await runInWorkspace(workspace, () => routineFactory.create({ label: 'Arroser les plantes', startDate: '2026-11-02', recurrence: rule({ weekdays: [1] }), moments: [{ fromTime: '09:00', dueTime: '10:00' }] }))).id;
});

describe('occurrences déplacées', () => {
  it('moves an occurrence to a free day: identified by its new day', async () => {
    expect(await runInWorkspace(workspace, () => moveRoutineOccurrence(id, '2026-11-09', '2026-11-10'))).toBe('2026-11-10');
    expect(await exceptions()).toMatchObject([{ date: '2026-11-09', kind: 'MOVED', startDate: '2026-11-10' }]);
    expect(await between('2026-11-09', '2026-11-15')).toEqual(['2026-11-10']);
  });

  it('asks what to do on a day that has its own occurrence, nothing moved', async () => {
    await expect(runInWorkspace(workspace, () => moveRoutineOccurrence(id, '2026-11-09', '2026-11-16'))).rejects.toThrow('Ce jour a déjà son occurrence');
    expect(await exceptions()).toEqual([]);
  });

  it('keeps both apart: the moved one identified by the day of its rule', async () => {
    expect(await runInWorkspace(workspace, () => moveRoutineOccurrence(id, '2026-11-09', '2026-11-16', undefined, 'KEEP_BOTH'))).toBe('2026-11-09');
    expect(await exceptions()).toMatchObject([{ date: '2026-11-09', apart: true }]);
    expect(await between('2026-11-16', '2026-11-16')).toEqual(['2026-11-09', '2026-11-16']);
  });

  it('does not move an occurrence already ticked', async () => {
    await runInWorkspace(workspace, () => setRoutineDone(id, true, '2026-11-02', 0, parisAt('2026-11-02', 7)));
    await expect(runInWorkspace(workspace, () => moveRoutineOccurrence(id, '2026-11-02', '2026-11-03'))).rejects.toThrow('Cette occurrence est déjà cochée');
  });

  it('keeps the start of a block placed by hand in the range of its moment, refused out of it', async () => {
    await runInWorkspace(workspace, () => changeRoutineOccurrence(id, '2026-11-09', 'THIS', '2026-11-09', 0, { fromTime: '09:00', dueTime: '10:00', at: '09:30' }));
    expect(await exceptions()).toMatchObject([{ date: '2026-11-09', times: [{ fromTime: '09:00', dueTime: '10:00', at: '09:30' }] }]);
    await expect(runInWorkspace(workspace, () => changeRoutineOccurrence(id, '2026-11-16', 'THIS', '2026-11-16', 0, { fromTime: '09:00', dueTime: '10:00', at: '11:00' }))).rejects.toThrow('L’heure du bloc doit tomber dans la plage du moment.');
    await expect(runInWorkspace(workspace, () => moveRoutineOccurrence(id, '2026-11-16', '2026-11-17', [{ fromTime: '09:00', dueTime: '10:00', at: '08:00' }]))).rejects.toThrow('L’heure du bloc doit tomber dans la plage du moment.');
    expect(await exceptions()).toHaveLength(1);
  });

  it('takes a block placed late on the first day of a moment over two days', async () => {
    // Every Monday from 20:00 to 22:00 the day after (26 hours): 23:00 on Monday is in it.
    const long = (await runInWorkspace(workspace, () => routineFactory.create({ label: 'Garde', startDate: '2026-11-02', recurrence: rule({ weekdays: [1] }), moments: [{ fromTime: '20:00', dueTime: '22:00', minutes: 26 * 60 }] }))).id;
    await expect(runInWorkspace(workspace, () => changeRoutineOccurrence(long, '2026-11-09', 'THIS', '2026-11-09', 0, { fromTime: '20:00', dueTime: '22:00', at: '23:00' }))).resolves.toEqual({ date: '2026-11-09', slot: 0 });
  });

  it('puts it back on its day: the exception removed', async () => {
    await runInWorkspace(workspace, () => moveRoutineOccurrence(id, '2026-11-09', '2026-11-10'));
    await runInWorkspace(workspace, () => removeRoutineException(id, '2026-11-09'));
    expect(await exceptions()).toEqual([]);
    expect(await between('2026-11-09', '2026-11-15')).toEqual(['2026-11-09']);
  });
});
