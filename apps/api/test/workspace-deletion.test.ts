import { beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteWorkspace } from '../src/services/workspaces/workspaces';

// The deletion of a workspace (`docs/business-rules/cross-cutting/workspaces.md`, « Suppression »): under the lock of
// the creation, in one transaction, the rows other rows forbid to delete go first, each by the service of its domain
// and limited to the workspace deleted, then the workspace itself and its cascade; the last workspace is refused.
// The real client of `db.ts` runs (its limits to the workspace, its transaction), on a fake Prisma client.

/** A query the fake Prisma client received: its model, its operation, its arguments, and whether it ran in the transaction. */
interface Sent {
  model: string;
  operation: string;
  args: unknown;
  inTransaction: boolean;
}

const fake = vi.hoisted(() => ({ sent: [] as Sent[], steps: [] as string[], workspaces: 2 }));

vi.mock('../src/generated/prisma/client', async (importOriginal) => {
  const original = await importOriginal<typeof import('../src/generated/prisma/client')>();
  /**
   * Answer of a query: the workspace asked for, the number of workspaces of the test, a count of one for a write.
   * @param {string} model Model (delegate name).
   * @param {string} operation Operation.
   * @returns {unknown} Answer.
   */
  const answer = (model: string, operation: string): unknown => {
    if (model === 'workspace' && operation === 'findUnique') return { id: 'perso', label: 'Perso', kind: 'PERSO', position: 1 };
    if (model === 'workspace' && operation === 'count') return fake.workspaces;
    return { count: 1 };
  };
  /**
   * Delegates of the models, each query noted.
   * @param {boolean} inTransaction Delegates of the transaction client.
   * @returns {object} Client.
   */
  const client = (inTransaction: boolean): object =>
    new Proxy(
      {},
      {
        get: (_target, key) => {
          if (key === 'then' || typeof key !== 'string') return undefined;
          if (key === '$executeRaw') {
            return (strings: TemplateStringsArray, ...values: unknown[]) => {
              fake.steps.push(`${strings.join('?').trim()} ${values.join(',')}`);
              return Promise.resolve(1);
            };
          }
          return new Proxy(
            {},
            {
              get: (_model, operation) => (args: unknown) => {
                fake.sent.push({ model: key, operation: String(operation), args, inTransaction });
                fake.steps.push(`${key}.${String(operation)}`);
                return Promise.resolve(answer(key, String(operation)));
              },
            },
          );
        },
      },
    );
  /** Fake Prisma client: `$transaction` runs its work on the transaction client; `$extends` runs the query hook of the extension. */
  class FakePrismaClient {
    /**
     * Runs a transaction.
     * @param {(tx: object) => Promise<unknown>} work Work.
     * @returns {Promise<unknown>} What it returns.
     */
    async $transaction(work: (tx: object) => Promise<unknown>): Promise<unknown> {
      fake.steps.push('begin');
      const result = await work(client(true));
      fake.steps.push('commit');
      return result;
    }

    /**
     * The extended client: each query of a model goes through the hook of the extension.
     * @param {{ query: { $allModels: { $allOperations: (params: object) => Promise<unknown> } } }} extension Extension.
     * @returns {object} Client.
     */
    $extends(extension: { query: { $allModels: { $allOperations: (params: object) => Promise<unknown> } } }): object {
      const outside = client(false) as Record<string, Record<string, (args: unknown) => Promise<unknown>>>;
      return new Proxy(
        {},
        {
          get: (_target, key) => {
            if (typeof key !== 'string' || key.startsWith('$') || key === 'then') return undefined;
            const model = key.charAt(0).toUpperCase() + key.slice(1);
            return new Proxy(
              {},
              {
                get: (_model, operation) => (args: unknown) =>
                  extension.query.$allModels.$allOperations({ model, operation: String(operation), args, query: (given: unknown) => outside[key][String(operation)](given) }),
              },
            );
          },
        },
      );
    }
  }
  return { ...original, PrismaClient: FakePrismaClient };
});

beforeEach(() => {
  fake.sent = [];
  fake.steps = [];
  fake.workspaces = 2;
});

describe('deletion of a workspace', () => {
  it('under the lock, in one transaction: its settlements, moves and documents by their domains, then the workspace', async () => {
    await deleteWorkspace('perso');
    expect(fake.steps).toEqual([
      'begin',
      // eslint-disable-next-line no-restricted-syntax -- the SQL of the lock, as sent, checked.
      'SELECT pg_advisory_xact_lock(?) 7301001',
      'workspace.findUnique',
      'workspace.count',
      'treasuryAllocation.deleteMany',
      'treasuryEntry.deleteMany',
      'treasuryCard.deleteMany',
      'accountingDocument.updateMany',
      'accountingDocument.deleteMany',
      'importedDocument.updateMany',
      'workspace.delete',
      'commit',
    ]);
    expect(fake.sent.every((query) => query.inTransaction)).toBe(true);
  });

  it('limits each deletion before the cascade to the workspace deleted', async () => {
    await deleteWorkspace('perso');
    const scoped = fake.sent.filter((query) => query.model !== 'workspace');
    expect(scoped).toHaveLength(6);
    for (const query of scoped) expect(query.args).toMatchObject({ where: { workspaceId: 'perso' } });
    expect(fake.sent.find((query) => query.model === 'workspace' && query.operation === 'delete')?.args).toEqual({ where: { id: 'perso' } });
  });

  it('refuses the last workspace, deleting nothing', async () => {
    fake.workspaces = 1;
    await expect(deleteWorkspace('perso')).rejects.toThrow('Le dernier espace ne peut pas être supprimé.');
    expect(fake.sent.filter((query) => /delete|update/i.test(query.operation))).toEqual([]);
  });
});
