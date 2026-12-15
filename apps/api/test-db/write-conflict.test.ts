import { describe, expect, it } from 'vitest';
import { GraphQLError } from 'graphql';
import { inTransaction, prisma } from '../src/db';
import { sharedRefusal, WRITE_CONFLICT_MESSAGE } from '../src/graphql/errors';
import { createCategory } from '../src/services/categories/categories';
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
});
