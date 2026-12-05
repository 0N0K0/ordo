import { vi } from 'vitest';
import { prisma } from '../src/db';
import { LATEST_CHECKS } from '../src/services/routines/routine-occurrences';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { workspaceOf } from '../prisma/fixtures/factories';
import { purgeWorkspace } from '../prisma/fixtures/purge';

/**
 * The professional workspace of the fixtures (the first one, created when there is none), emptied of its data
 * (`purgeWorkspace`: the account, its « Moi » and the other workspaces stay): the start of each test.
 * @returns {Promise<WorkspaceScope>} Workspace, to run the services in (`runInWorkspace`).
 */
export async function freshWorkspace(): Promise<WorkspaceScope> {
  const { id, kind } = await workspaceOf('PRO', 'Atelier');
  const scope = { id, kind };
  await runInWorkspace(scope, purgeWorkspace);
  return scope;
}

/**
 * Stops the clock of the app at an instant (`Date` only: the timers of the database client keep running): « now » and
 * « today » of the services. Set back after each test (`setup.ts`).
 * @param {Date} instant Instant.
 * @returns {void}
 */
export function freezeAt(instant: Date): void {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(instant);
}

/**
 * A routine as the services read it for its occurrences: its row with its latest ticks (`LATEST_CHECKS`).
 * @param {string} id Routine.
 * @returns {Promise<object>} Routine with its ticks.
 */
export const routineWithChecks = (id: string) => prisma.routine.findUniqueOrThrow({ where: { id }, include: { checks: LATEST_CHECKS } });
