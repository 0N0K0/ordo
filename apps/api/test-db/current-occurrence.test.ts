import { beforeEach, describe, expect, it } from 'vitest';
import { occurrencesOf, setRoutineDone } from '../src/services/routines/routines';
import { loadScheduleContext } from '../src/services/routines/routine-occurrences';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { parisAt, routineFactory, rule } from '../prisma/fixtures/factories';
import { freezeAt, freshWorkspace, routineWithChecks } from './database';

// Current occurrence of a routine at an instant (`docs/business-rules/activities/routines.md`, « Occurrence en cours et
// suivante »): a night still running and not done stays current; read from the routine and its ticks as stored.

let workspace: WorkspaceScope;

/**
 * Current and next occurrences of a routine at an instant, as the services read them (its row, its ticks, the schedules).
 * @param {string} id Routine.
 * @param {Date} at Instant.
 * @returns {Promise<{ current: string | null, next: string | null }>} Occurrences.
 */
const occurrencesAt = (id: string, at: Date) => runInWorkspace(workspace, async () => occurrencesOf(await routineWithChecks(id), at, await loadScheduleContext()));

/**
 * A night every day from Monday 2 November 2026, 22:00 to 06:00 the next day.
 * @returns {Promise<string>} Routine id.
 */
const night = async () =>
  (await runInWorkspace(workspace, () => routineFactory.create({ label: 'Veille de nuit', startDate: '2026-11-02', moments: [{ fromTime: '22:00', dueTime: '06:00', minutes: 480 }] }))).id;

beforeEach(async () => {
  freezeAt(parisAt('2026-11-03', 3));
  workspace = await freshWorkspace();
});

describe('occurrence en cours à un instant', () => {
  it('keeps the night of Monday current on Tuesday at 03:00, the one of Tuesday next', async () => {
    const id = await night();
    expect(await occurrencesAt(id, parisAt('2026-11-03', 3))).toEqual({ current: '2026-11-02', next: '2026-11-03' });
  });

  it('gives Tuesday once the night of Monday is over (06:00)', async () => {
    const id = await night();
    expect((await occurrencesAt(id, parisAt('2026-11-03', 6))).current).toBe('2026-11-03');
  });

  it('gives Tuesday at 03:00 once the night of Monday is ticked', async () => {
    const id = await night();
    await runInWorkspace(workspace, () => setRoutineDone(id, true, '2026-11-02', 0, parisAt('2026-11-03', 2)));
    expect((await occurrencesAt(id, parisAt('2026-11-03', 3))).current).toBe('2026-11-03');
  });

  it('has no current occurrence before its first time, the first one next', async () => {
    const { id } = await runInWorkspace(workspace, () => routineFactory.create({ label: 'Arroser les plantes', startDate: '2026-11-09', recurrence: rule({ weekdays: [1] }) }));
    expect(await occurrencesAt(id, parisAt('2026-11-03', 3))).toEqual({ current: null, next: '2026-11-09' });
  });
});
