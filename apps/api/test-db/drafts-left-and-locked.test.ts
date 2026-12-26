import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DRAFT_PARENT_MESSAGE, DRAFT_POINTED_MESSAGE, POINTED_DRAFT_MESSAGE, TIME_SPENT_DRAFT_MESSAGE } from '@ordo/shared';
import { prisma } from '../src/db';
import { ARCHIVED_MESSAGE } from '../src/services/core/archive';
import { NOT_DRAFT } from '../src/services/core/drafts';
import { createAccount } from '../src/services/treasury/treasury';
import { setPointed } from '../src/services/treasury/treasury-pointing';
import { createTimeEntry } from '../src/services/tasks/time-entries';
import { setDraft } from '../src/services/workspaces/drafts';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { createEntry, EMPTY_ENTRY, parisAt, taskFactory } from '../prisma/fixtures/factories';
import { freezeAt, freshWorkspace } from './database';

// A selection made drafts or active leaving the refused elements as they were (`leaveRefused`,
// `docs/business-rules/cross-cutting/drafts.md`, « Mutation commune »), and a forecast made a draft and pointed at once
// never both (the forecasts locked by both, `lockEntries`).

let workspace: WorkspaceScope;

beforeEach(async () => {
  freezeAt(parisAt('2026-11-02', 9));
  workspace = await freshWorkspace();
});

afterEach(() => {
  vi.restoreAllMocks();
});

/**
 * Runs a function in the workspace of the test.
 * @param {() => Promise<T>} fn Function.
 * @returns {Promise<T>} Its result.
 */
const inWorkspace = <T>(fn: () => Promise<T>): Promise<T> => runInWorkspace(workspace, fn);

/**
 * Message of the refusal of a write, none when it is accepted.
 * @param {() => Promise<unknown>} write Write.
 * @returns {Promise<string | null>} Message.
 */
const refusal = (write: () => Promise<unknown>): Promise<string | null> =>
  write().then(
    () => null,
    (error: unknown) => (error instanceof Error ? error.message : String(error)),
  );

/**
 * Whether a write is over within a while (`'done'`), or still waiting then (`'waiting'`).
 * @param {Promise<unknown>} write Write.
 * @param {number} ms While, in milliseconds.
 * @returns {Promise<'done' | 'waiting'>} Its state then.
 */
const within = (write: Promise<unknown>, ms: number): Promise<'done' | 'waiting'> =>
  Promise.race([write.then(() => 'done' as const), new Promise<'waiting'>((resolve) => setTimeout(() => resolve('waiting'), ms))]);

/**
 * A forecast of an account opened on 1 October 2026 (the account created with the first one).
 * @param {string} label Label.
 * @returns {Promise<string>} Its id.
 */
async function forecast(label: string): Promise<string> {
  const accountId = (await prisma.treasuryAccount.findFirst({ select: { id: true } }))?.id ?? (await createAccount({ label: 'Compte courant', openingBalance: 1000, openingDate: '2026-10-01' })).id;
  return (await createEntry({ ...EMPTY_ENTRY, accountId, status: 'FORECAST', date: '2026-11-10', label, amount: -100, categoryIds: [], methodId: null })).id;
}

/**
 * Holds the writes of entries whose data match until a promise is over (`prisma.treasuryEntry.updateMany`, inside the
 * transaction of the save).
 * @param {(data: { pointed?: boolean, draft?: boolean }) => boolean} held Writes held.
 * @param {Promise<unknown>} until Promise released on.
 * @returns {Promise<void>} Over once such a write is held.
 */
function holdEntryWrites(held: (data: { pointed?: boolean; draft?: boolean }) => boolean, until: Promise<unknown>): Promise<void> {
  const write = prisma.treasuryEntry.updateMany.bind(prisma.treasuryEntry);
  let reached: () => void = () => undefined;
  const holding = new Promise<void>((resolve) => {
    reached = resolve;
  });
  vi.spyOn(prisma.treasuryEntry, 'updateMany').mockImplementation(((args: Parameters<typeof prisma.treasuryEntry.updateMany>[0]) => {
    if (!held(args.data as { pointed?: boolean; draft?: boolean })) return write(args);
    reached();
    return until.then(() => write(args));
  }) as unknown as typeof prisma.treasuryEntry.updateMany);
  return holding;
}

/**
 * A promise released by hand.
 * @returns {{ released: Promise<void>, release: () => void }} The promise and its release.
 */
function gate(): { released: Promise<void>; release: () => void } {
  let release: () => void = () => undefined;
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { released, release };
}

describe('une sélection mise en brouillon en laissant les refusés', () => {
  it('forecasts: the pointed one left with why, the others made drafts', async () => {
    await inWorkspace(async () => {
      const [rent, pointed, gift] = [await forecast('Loyer'), await forecast('Pointée'), await forecast('Cadeau')];
      await setPointed({ entryIds: [pointed], pointed: true });
      const outcome = await setDraft('TREASURY_ENTRY', [rent, pointed, gift], true, { leaveRefused: true });
      expect(outcome).toEqual({ ids: [rent, gift], left: [{ id: pointed, message: POINTED_DRAFT_MESSAGE }] });
      const drafts = await prisma.treasuryEntry.findMany({ where: { draft: true }, select: { id: true } });
      expect(drafts.map((entry) => entry.id).sort()).toEqual([rent, gift].sort());
      // Without it, all or none.
      expect(await refusal(() => setDraft('TREASURY_ENTRY', [rent, pointed], false))).toBeNull();
      expect(await refusal(() => setDraft('TREASURY_ENTRY', [rent, pointed], true))).toBe(POINTED_DRAFT_MESSAGE);
      expect((await prisma.treasuryEntry.findUniqueOrThrow({ where: { id: rent } })).draft).toBe(false);
    });
  });

  it('tasks: one with time spent below left whole, one under it checked on its own, the others made drafts', async () => {
    await inWorkspace(async () => {
      const parent = await taskFactory.create({ label: 'Parent' });
      const timed = await taskFactory.create({ label: 'Chronométrée', parentId: parent.id });
      const free = await taskFactory.create({ label: 'Libre', parentId: parent.id });
      const other = await taskFactory.create({ label: 'Autre' });
      await createTimeEntry({ taskIds: [timed.id], startedAt: parisAt('2026-11-02', 8), duration: 600 });
      const outcome = await setDraft('TASK', [parent.id, timed.id, free.id, other.id], true, { leaveRefused: true });
      expect(outcome.ids).toEqual([free.id, other.id]);
      expect(outcome.left).toEqual([
        { id: parent.id, message: TIME_SPENT_DRAFT_MESSAGE },
        { id: timed.id, message: TIME_SPENT_DRAFT_MESSAGE },
      ]);
      const states = await prisma.task.findMany({ select: { id: true, draft: true, draftByCascade: true } });
      expect(Object.fromEntries(states.map((task) => [task.id, [task.draft, task.draftByCascade]]))).toEqual({
        [parent.id]: [false, false],
        [timed.id]: [false, false],
        [free.id]: [true, false],
        [other.id]: [true, false],
      });
    });
  });

  it('made active: one under a draft left out of the selection left with why, the others made active', async () => {
    await inWorkspace(async () => {
      const parent = await taskFactory.create({ label: 'Parent' });
      const child = await taskFactory.create({ label: 'Enfant', parentId: parent.id });
      const other = await taskFactory.create({ label: 'Autre' });
      await setDraft('TASK', [parent.id, other.id], true);
      await setDraft('TASK', [child.id], true, { ownDrafts: [child.id] });
      const outcome = await setDraft('TASK', [child.id, other.id], false, { leaveRefused: true });
      expect(outcome).toEqual({ ids: [other.id], left: [{ id: child.id, message: DRAFT_PARENT_MESSAGE }] });
      expect((await prisma.task.findUniqueOrThrow({ where: { id: other.id } })).draft).toBe(false);
      expect((await prisma.task.findUniqueOrThrow({ where: { id: child.id } })).draft).toBe(true);
    });
  });

  it('made active: a parent refused under a draft, its sub-task of the selection refused in turn', async () => {
    await inWorkspace(async () => {
      const top = await taskFactory.create({ label: 'Haut' });
      const parent = await taskFactory.create({ label: 'Parent', parentId: top.id });
      const child = await taskFactory.create({ label: 'Enfant', parentId: parent.id });
      await setDraft('TASK', [top.id], true);
      const outcome = await setDraft('TASK', [parent.id, child.id], false, { leaveRefused: true });
      expect(outcome).toEqual({
        ids: [],
        left: [
          { id: parent.id, message: DRAFT_PARENT_MESSAGE },
          { id: child.id, message: DRAFT_PARENT_MESSAGE },
        ],
      });
      const states = await prisma.task.findMany({ select: { draft: true } });
      expect(states.every((task) => task.draft)).toBe(true);
    });
  });

  it('an archived element left with why, the others changed; an undo with drafts on their own leaves those refused untouched', async () => {
    await inWorkspace(async () => {
      const [rent, old] = [await forecast('Loyer'), await forecast('Ancienne')];
      await prisma.treasuryEntry.update({ where: { id: old }, data: { archivedAt: new Date() } });
      const outcome = await setDraft('TREASURY_ENTRY', [rent, old], true, { leaveRefused: true });
      expect(outcome).toEqual({ ids: [rent], left: [{ id: old, message: ARCHIVED_MESSAGE }] });
      const parent = await taskFactory.create({ label: 'Parent' });
      const timed = await taskFactory.create({ label: 'Chronométrée', parentId: parent.id });
      await createTimeEntry({ taskIds: [timed.id], startedAt: parisAt('2026-11-02', 8), duration: 600 });
      const undo = await setDraft('TASK', [parent.id], true, { ownDrafts: [parent.id], leaveRefused: true });
      expect(undo.left).toEqual([{ id: parent.id, message: TIME_SPENT_DRAFT_MESSAGE }]);
      expect(await prisma.task.findUniqueOrThrow({ where: { id: parent.id }, select: { draft: true, draftByCascade: true } })).toEqual({ ...NOT_DRAFT, draftByCascade: false });
    });
  });
});

describe('une prévision mise en brouillon et pointée en même temps', () => {
  it('pointed first: the draft waits for the pointing, then is refused; never a draft pointed', async () => {
    const id = await inWorkspace(() => forecast('Loyer'));
    const { released, release } = gate();
    const holding = holdEntryWrites((data) => data.pointed === true, released);
    const pointing = inWorkspace(() => setPointed({ entryIds: [id], pointed: true }));
    await holding;
    const drafting = inWorkspace(() => refusal(() => setDraft('TREASURY_ENTRY', [id], true)));
    expect(await within(drafting, 500)).toBe('waiting');
    release();
    await pointing;
    expect(await drafting).toBe(POINTED_DRAFT_MESSAGE);
    expect(await inWorkspace(() => prisma.treasuryEntry.findUniqueOrThrow({ where: { id }, select: { draft: true, pointed: true } }))).toEqual({ ...NOT_DRAFT, pointed: true });
  });

  it('made a draft first: the pointing waits for it, then is refused; never a draft pointed', async () => {
    const id = await inWorkspace(() => forecast('Loyer'));
    const { released, release } = gate();
    const holding = holdEntryWrites((data) => data.draft === true, released);
    const drafting = inWorkspace(() => setDraft('TREASURY_ENTRY', [id], true));
    await holding;
    const pointing = inWorkspace(() => refusal(() => setPointed({ entryIds: [id], pointed: true })));
    expect(await within(pointing, 500)).toBe('waiting');
    release();
    await drafting;
    expect(await pointing).toBe(DRAFT_POINTED_MESSAGE);
    expect(await inWorkspace(() => prisma.treasuryEntry.findUniqueOrThrow({ where: { id }, select: { draft: true, pointed: true } }))).toEqual({ draft: true, pointed: false });
  });
});
