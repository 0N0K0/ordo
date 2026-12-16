import { vi } from 'vitest';
import { prisma, unscopedPrisma } from '../src/db';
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

/**
 * Runs a test with a user of its own, deleted afterwards with what it holds (its rings and timers, by cascade), even
 * when the test fails: users belong to the whole app, and the account that administers it is never touched.
 * @param {string} name Start of its username and mail, to recognise it.
 * @param {Function} test Test, given the user.
 * @returns {Promise<void>} Once the user is deleted.
 */
export async function withDisposableUser(name: string, test: (user: { id: string }) => Promise<void>): Promise<void> {
  const unique = `${name}-${Date.now()}`;
  const user = await unscopedPrisma.user.create({ data: { username: unique, email: `${unique}@example.org`, passwordHash: '-' }, select: { id: true } });
  try {
    await test(user);
  } finally {
    await unscopedPrisma.user.delete({ where: { id: user.id } });
  }
}

/**
 * Gives an item of a shopping list what a list of its own asks for (a share, as a list added to it brings): its quantity
 * is then computed from it, less the stock of its product followed in stock. In the current workspace.
 * @param {string} itemId Item.
 * @param {number} needed What the list asks for.
 * @returns {Promise<void>} Once given.
 */
export async function needOf(itemId: string, needed: number): Promise<void> {
  // A label of its own: lists are unique by label in the workspace.
  const list = await prisma.list.create({ data: { label: `Besoin de ${needed} — ${itemId}` } });
  await prisma.shoppingItemSource.create({ data: { itemId, listId: list.id, label: list.label, needed } });
}
