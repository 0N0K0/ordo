import { describe, expect, it } from 'vitest';
import { GraphQLError } from 'graphql';
import { inTransaction, prisma } from '../src/db';
import { isWriteConflict, sharedRefusal, WRITE_CONFLICT_MESSAGE } from '../src/graphql/errors';
import { createCategory, lockCategories } from '../src/services/categories/categories';
import { runInWorkspace } from '../src/workspace-context';
import { freshWorkspace } from './database';

// Two writes the database stops because they wait for each other (`docs/business-rules/cross-cutting/errors.md`): told
// as a conflict to do again, never as an unexpected error.

describe('écritures qui s’attendent l’une l’autre', () => {
  it('one of them stopped by the database: told as a conflict to do again, nothing written', async () => {
    const workspace = await freshWorkspace();
    const [first, second] = await runInWorkspace(workspace, async () => [await createCategory({ label: 'Maison', parentId: null }), await createCategory({ label: 'Travail', parentId: null })]);
    // Each holds one row, then waits for the other's.
    let arrived = 0;
    let both: () => void = () => undefined;
    const holding = new Promise<void>((resolve) => {
      both = resolve;
    });
    /**
     * Writes two categories, one after the other, in one transaction.
     * @param {string} one First written.
     * @param {string} other Then written.
     * @returns {Promise<void>}
     */
    const write = (one: string, other: string) =>
      runInWorkspace(workspace, () =>
        inTransaction(async () => {
          await prisma.category.update({ where: { id: one }, data: { color: '#111111' } });
          arrived += 1;
          if (arrived === 2) both();
          await holding;
          await prisma.category.update({ where: { id: other }, data: { color: '#222222' } });
        }),
      );
    const results = await Promise.allSettled([write(first.id, second.id), write(second.id, first.id)]);
    const stopped = results.filter((result): result is PromiseRejectedResult => result.status === 'rejected');
    expect(stopped).toHaveLength(1);
    const told = sharedRefusal(new GraphQLError('Unexpected error.', { originalError: stopped[0].reason as Error }));
    expect(told).toBeInstanceOf(GraphQLError);
    expect((told as GraphQLError).message).toBe(WRITE_CONFLICT_MESSAGE);
    expect((told as GraphQLError).extensions.code).toBe('CONFLICT');
  });

  it('stopped while taking the lock of the categories (a raw query, `lockCategories`): seen as a conflict too', async () => {
    const workspace = await freshWorkspace();
    const [first, second] = await runInWorkspace(workspace, async () => [await createCategory({ label: 'Maison', parentId: null }), await createCategory({ label: 'Travail', parentId: null })]);
    let held: () => void = () => undefined;
    const holding = new Promise<void>((resolve) => {
      held = resolve;
    });
    let go: () => void = () => undefined;
    const going = new Promise<void>((resolve) => {
      go = resolve;
    });
    // The first holds « Maison », then waits for every category (« Travail » held by the second) in `lockCategories`.
    const locking = runInWorkspace(workspace, () =>
      inTransaction(async () => {
        await prisma.category.update({ where: { id: first.id }, data: { color: '#111111' } });
        await holding;
        await lockCategories();
      }),
    );
    // The second holds « Travail », then waits for « Maison » once the first waits: the first, waiting first, is stopped.
    const writing = runInWorkspace(workspace, () =>
      inTransaction(async () => {
        await prisma.category.update({ where: { id: second.id }, data: { color: '#111111' } });
        held();
        await going;
        await prisma.category.update({ where: { id: first.id }, data: { color: '#222222' } });
      }),
    );
    for (let tries = 0; tries < 500; tries += 1) {
      const [{ waiting }] = await prisma.$queryRaw<{ waiting: number }[]>`SELECT count(*)::int AS "waiting" FROM pg_stat_activity WHERE "datname" = current_database() AND "wait_event_type" = 'Lock'`;
      if (waiting >= 1) break;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    go();
    const [locked, written] = await Promise.allSettled([locking, writing]);
    expect(written.status).toBe('fulfilled');
    expect(locked.status).toBe('rejected');
    // The shape of the installed client and adapter: P2010 of a raw query, the code of the database under it.
    const reason = (locked as PromiseRejectedResult).reason as { code?: string };
    expect(reason.code).toBe('P2010');
    expect(isWriteConflict(reason)).toBe(true);
    expect((sharedRefusal(reason) as GraphQLError).message).toBe(WRITE_CONFLICT_MESSAGE);
  });
});
