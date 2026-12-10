import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TREE_LOOP_MESSAGE } from '@ordo/shared';
import { assertTreeParent } from '../src/services/core/trees';
import { COMMENT_TARGETS, deleteMailComments } from '../src/services/core/comments';
import { runInWorkspace } from '../src/workspace-context';
import { countingClient, rowsAnswer } from './query-counter';

/** A tree of stock locations: a house, its kitchen under it, the cupboard under the kitchen. */
const ROWS = {
  stockLocation: [
    { id: 'house', parentId: null },
    { id: 'kitchen', parentId: 'house' },
    { id: 'cupboard', parentId: 'kitchen' },
  ],
};

// The client of the services, read on each use: the fake one of the test.
const fake = vi.hoisted(() => ({ client: {} as object }));

vi.mock('../src/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/db')>()),
  prisma: new Proxy({}, { get: (_target, key) => Reflect.get(fake.client, key) }),
  unscopedPrisma: new Proxy({}, { get: (_target, key) => Reflect.get(fake.client, key) }),
  inTransaction: (work: () => Promise<unknown>) => work(),
  afterCommit: (job: () => void) => job(),
}));

vi.mock('../src/services/core/delegate', () => ({
  modelDelegate: (model: string, client: object = fake.client) => Reflect.get(client, model),
}));

const counter = countingClient(rowsAnswer(ROWS));
fake.client = counter.client;

/**
 * Runs a service in a workspace.
 * @param {() => Promise<T>} work Service.
 * @returns {Promise<T>} Its result.
 */
const run = <T>(work: () => Promise<T>): Promise<T> => runInWorkspace({ id: 'workspace', kind: 'PERSO' }, work);

/**
 * Puts a location under a parent, as every tree checks it.
 * @param {string} parentId Parent chosen.
 * @param {string} id Location moved.
 * @returns {Promise<void>}
 */
const place = (parentId: string, id: string) => run(() => assertTreeParent('stockLocation', parentId, id, { missing: 'Emplacement parent' }));

describe('an item of a tree put under itself or one of its descendants', () => {
  beforeEach(() => counter.reset());

  it('under itself: the one message of every tree', async () => {
    await expect(place('kitchen', 'kitchen')).rejects.toThrow(TREE_LOOP_MESSAGE);
  });

  it('under a descendant, at any depth: the same message', async () => {
    await expect(place('kitchen', 'house')).rejects.toThrow(TREE_LOOP_MESSAGE);
    await expect(place('cupboard', 'house')).rejects.toThrow(TREE_LOOP_MESSAGE);
  });

  it('under another branch or an ancestor: accepted', async () => {
    await expect(place('house', 'cupboard')).resolves.toBeUndefined();
  });

  it('under a parent that does not exist: not found, not a loop', async () => {
    await expect(place('garage', 'kitchen')).rejects.toThrow('Emplacement parent introuvable.');
  });
});

describe('comments of a mail, by its Message-ID header', () => {
  beforeEach(() => counter.reset());

  it('are on the column of the header, `mailHeaderId`', () => {
    expect(COMMENT_TARGETS.MAIL).toBe('mailHeaderId');
  });

  it('deleted with their mails by the header: one query on `mailHeaderId`', async () => {
    await run(() => deleteMailComments(['one@example.org', 'two@example.org']));
    expect(counter.queries).toEqual([{ model: 'comment', operation: 'deleteMany', args: { where: { mailHeaderId: { in: ['one@example.org', 'two@example.org'] } } } }]);
  });

  it('none deleted without a mail: no query', async () => {
    await run(() => deleteMailComments([]));
    expect(counter.queries).toEqual([]);
  });
});
