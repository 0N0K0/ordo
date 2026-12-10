import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/db';
import { createAccount, realizeForecast, updateEntry } from '../src/services/treasury/treasury';
import { groupEntries, moveEntriesIntoSplit } from '../src/services/treasury/treasury-moves';
import { setPointed } from '../src/services/treasury/treasury-pointing';
import { importStatement } from '../src/services/treasury/treasury-import';
import { ARCHIVED_MESSAGE } from '../src/services/core/archive';
import { setArchived } from '../src/services/workspaces/archive';
import { BY_POSITION_ONLY } from '../src/services/core/ordering';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { createEntry, EMPTY_ENTRY, parisAt } from '../prisma/fixtures/factories';
import { freezeAt, freshWorkspace } from './database';

// Pointing of entries and lines (`docs/business-rules/finances/treasury.md`, « Pointage »).

let workspace: WorkspaceScope;

beforeEach(async () => {
  freezeAt(parisAt('2026-11-02', 9));
  workspace = await freshWorkspace();
});

/**
 * An account of the workspace.
 * @param {string} [label] Label. Optional. Default = « Compte courant ».
 * @returns {Promise<string>} Account id.
 */
const account = async (label = 'Compte courant') => (await createAccount({ label, openingBalance: 0, openingDate: '2026-10-01' })).id;

/**
 * An entry not split of an account.
 * @param {string} accountId Account.
 * @param {string} label Label.
 * @param {number} amount Signed amount.
 * @param {'ACTUAL' | 'FORECAST'} [status] Status. Optional. Default = actual.
 * @returns {Promise<{ id: string }>} Entry.
 */
const entry = (accountId: string, label: string, amount: number, status: 'ACTUAL' | 'FORECAST' = 'ACTUAL') =>
  createEntry({ ...EMPTY_ENTRY, accountId, status, date: '2026-11-03', label, amount, categoryIds: [], methodId: null });

/**
 * A card withdrawal of −100 €: a line of −30 € without a day of its own, a line of −70 € of 1 November.
 * @param {string} accountId Account.
 * @returns {Promise<{ id: string }>} Entry.
 */
const card = (accountId: string) =>
  createEntry({
    ...EMPTY_ENTRY,
    accountId,
    status: 'ACTUAL',
    date: '2026-11-03',
    label: 'Prélèvement carte',
    amount: -100,
    categoryIds: [],
    methodId: null,
    lines: [
      { label: 'Librairie', mode: 'AMOUNT', value: -30, memberId: null, categoryIds: [], contextId: null },
      { label: 'Courses', mode: 'AMOUNT', value: -70, memberId: null, categoryIds: [], contextId: null, date: '2026-11-01' },
    ],
  });

/**
 * Pointing of an entry.
 * @param {string} id Entry.
 * @returns {Promise<boolean>} Pointed.
 */
const pointedEntry = async (id: string) => (await prisma.treasuryEntry.findUniqueOrThrow({ where: { id } })).pointed;

/**
 * Lines of an entry, in order: id, label and pointing.
 * @param {string} entryId Entry.
 * @returns {Promise<{ id: string, label: string | null, pointed: boolean }[]>} Lines.
 */
const linesOf = async (entryId: string) =>
  (await prisma.treasuryEntryLine.findMany({ where: { entryId }, orderBy: BY_POSITION_ONLY })).map((line) => ({ id: line.id, label: line.label, pointed: line.pointed }));

describe('pointer', () => {
  it('points and unpoints entries and lines, in bulk; the entry and its lines apart; gives the entries changed', async () => {
    await runInWorkspace(workspace, async () => {
      const accountId = await account();
      const bread = await entry(accountId, 'Pain', -2);
      const withdrawal = await card(accountId);
      const [first, second] = await linesOf(withdrawal.id);
      expect((await setPointed({ entryIds: [bread.id, withdrawal.id], pointed: true })).sort()).toEqual([bread.id, withdrawal.id].sort());
      expect(await pointedEntry(withdrawal.id)).toBe(true);
      // Its lines are not pointed with it.
      expect((await linesOf(withdrawal.id)).map((line) => line.pointed)).toEqual([false, false]);
      expect(await setPointed({ lineIds: [first.id], pointed: true })).toEqual([withdrawal.id]);
      expect((await linesOf(withdrawal.id)).map((line) => line.pointed)).toEqual([true, false]);
      await setPointed({ entryIds: [withdrawal.id], lineIds: [second.id], pointed: false });
      expect(await pointedEntry(withdrawal.id)).toBe(false);
      expect((await linesOf(withdrawal.id)).map((line) => line.pointed)).toEqual([true, false]);
      expect(await pointedEntry(bread.id)).toBe(true);
    });
  });

  it('a forecast, a line of a forecast, an archived entry: refused, nothing changed', async () => {
    await runInWorkspace(workspace, async () => {
      const accountId = await account();
      const rent = await createEntry({
        ...EMPTY_ENTRY,
        accountId,
        status: 'FORECAST',
        date: '2026-11-05',
        label: 'Loyer + charges',
        amount: -900,
        categoryIds: [],
        methodId: null,
        lines: [{ label: 'Loyer', mode: 'AMOUNT', value: -800, memberId: null, categoryIds: [], contextId: null }],
      });
      const bread = await entry(accountId, 'Pain', -2);
      await expect(setPointed({ entryIds: [bread.id, rent.id], pointed: true })).rejects.toThrow('Seul un mouvement réel se pointe.');
      expect(await pointedEntry(bread.id)).toBe(false);
      const [line] = await linesOf(rent.id);
      await expect(setPointed({ lineIds: [line.id], pointed: true })).rejects.toThrow('Seule une ligne d’un mouvement réel se pointe.');
      await setArchived('TREASURY_ENTRY', [bread.id], true);
      await expect(setPointed({ entryIds: [bread.id], pointed: true })).rejects.toThrow(ARCHIVED_MESSAGE);
      await expect(setPointed({ entryIds: [], pointed: true })).rejects.toThrow();
    });
  });

  it('the database refuses a pointed forecast', async () => {
    await runInWorkspace(workspace, async () => {
      const accountId = await account();
      const bread = await entry(accountId, 'Pain', -2);
      await expect(prisma.treasuryEntry.update({ where: { id: bread.id }, data: { status: 'FORECAST', pointed: true } })).rejects.toThrow();
    });
  });
});

describe('dépointé par un changement', () => {
  it('its amount, its day or its account changed: the entry is no longer pointed; its label changed, it stays', async () => {
    await runInWorkspace(workspace, async () => {
      const accountId = await account();
      const savings = await account('Livret');
      const bread = await entry(accountId, 'Pain', -2);
      for (const change of [{ amount: -3 }, { date: '2026-11-04' }, { accountId: savings }]) {
        await setPointed({ entryIds: [bread.id], pointed: true });
        await updateEntry(bread.id, { label: 'Baguette' });
        expect(await pointedEntry(bread.id)).toBe(true);
        expect((await updateEntry(bread.id, change)).pointed).toBe(false);
      }
    });
  });

  it('a line whose amount or day changes is no longer pointed, the others and the entry stay', async () => {
    await runInWorkspace(workspace, async () => {
      const accountId = await account();
      const withdrawal = await card(accountId);
      const [first, second] = await linesOf(withdrawal.id);
      await setPointed({ entryIds: [withdrawal.id], lineIds: [first.id, second.id], pointed: true });
      const lines = [
        { id: first.id, label: 'Librairie', mode: 'AMOUNT' as const, value: -35, memberId: null, categoryIds: [], contextId: null },
        { id: second.id, label: 'Courses', mode: 'AMOUNT' as const, value: -65, memberId: null, categoryIds: [], contextId: null, date: '2026-11-01' },
      ];
      await updateEntry(withdrawal.id, { lines });
      expect(await pointedEntry(withdrawal.id)).toBe(true);
      expect((await linesOf(withdrawal.id)).map((line) => line.pointed)).toEqual([false, false]);
      await setPointed({ lineIds: [first.id, second.id], pointed: true });
      // The day of the entry: its line without a day of its own follows it, not the other.
      await updateEntry(withdrawal.id, { date: '2026-11-04' });
      expect(await pointedEntry(withdrawal.id)).toBe(false);
      expect((await linesOf(withdrawal.id)).map((line) => line.pointed)).toEqual([false, true]);
    });
  });

  it('turned forecast: the entry and its lines are no longer pointed', async () => {
    await runInWorkspace(workspace, async () => {
      const accountId = await account();
      const withdrawal = await card(accountId);
      const lineIds = (await linesOf(withdrawal.id)).map((line) => line.id);
      await setPointed({ entryIds: [withdrawal.id], lineIds, pointed: true });
      await updateEntry(withdrawal.id, { status: 'FORECAST' });
      expect(await pointedEntry(withdrawal.id)).toBe(false);
      expect((await linesOf(withdrawal.id)).map((line) => line.pointed)).toEqual([false, false]);
    });
  });
});

describe('pointage des mouvements mis dans une répartition, groupés, copiés', () => {
  it('moved: the pointing of an entry goes to its line; the target keeps its own, its rest line is not pointed', async () => {
    await runInWorkspace(workspace, async () => {
      const accountId = await account();
      const target = await entry(accountId, 'Prélèvement carte', -150);
      const book = await entry(accountId, 'Livre', -50);
      const bread = await entry(accountId, 'Pain', -2);
      await setPointed({ entryIds: [target.id, book.id], pointed: true });
      await moveEntriesIntoSplit({ entryIds: [book.id, bread.id], targetId: target.id });
      expect(await pointedEntry(target.id)).toBe(true);
      expect((await linesOf(target.id)).map(({ label, pointed }) => ({ label, pointed }))).toEqual([
        { label: 'Livre', pointed: true },
        { label: 'Pain', pointed: false },
      ]);
    });
  });

  it('a split entry moved: its lines keep their pointing, what they leave takes the entry’s', async () => {
    await runInWorkspace(workspace, async () => {
      const accountId = await account();
      const target = await entry(accountId, 'Relevé carte', -300);
      const shopping = await createEntry({
        ...EMPTY_ENTRY,
        accountId,
        status: 'ACTUAL',
        date: '2026-11-03',
        label: 'Courses',
        amount: -100,
        categoryIds: [],
        methodId: null,
        lines: [{ label: 'Glace', mode: 'AMOUNT', value: -30, memberId: null, categoryIds: [], contextId: null }],
      });
      const [ice] = await linesOf(shopping.id);
      await setPointed({ entryIds: [shopping.id], lineIds: [ice.id], pointed: true });
      await moveEntriesIntoSplit({ entryIds: [shopping.id], targetId: target.id });
      expect((await linesOf(target.id)).map(({ label, pointed }) => ({ label, pointed }))).toEqual([
        { label: 'Glace', pointed: true },
        { label: 'Courses', pointed: true },
      ]);
    });
  });

  it('copied: the lines are not pointed, the entries copied keep their pointing; a new group is not pointed', async () => {
    await runInWorkspace(workspace, async () => {
      const accountId = await account();
      const target = await entry(accountId, 'Prélèvement carte', -150);
      const book = await entry(accountId, 'Livre', -50);
      const bread = await entry(accountId, 'Pain', -2);
      await setPointed({ entryIds: [book.id, bread.id], pointed: true });
      await moveEntriesIntoSplit({ entryIds: [book.id], targetId: target.id, copy: true });
      expect((await linesOf(target.id)).map((line) => line.pointed)).toEqual([false]);
      expect(await pointedEntry(book.id)).toBe(true);
      const copied = await groupEntries({ entryIds: [book.id, bread.id], accountId, date: '2026-11-30', label: 'Carte', amount: -52, copy: true });
      expect(copied.pointed).toBe(false);
      expect((await linesOf(copied.id)).map((line) => line.pointed)).toEqual([false, false]);
      const grouped = await groupEntries({ entryIds: [book.id, bread.id], accountId, date: '2026-11-30', label: 'Carte', amount: -52 });
      expect(grouped.pointed).toBe(false);
      expect((await linesOf(grouped.id)).map((line) => line.pointed)).toEqual([true, true]);
    });
  });
});

describe('grouper', () => {
  it('moved into a new group: each line keeps the pointing of its entry, the new entry is not pointed', async () => {
    await runInWorkspace(workspace, async () => {
      const accountId = await account();
      const book = await entry(accountId, 'Livre', -50);
      const bread = await entry(accountId, 'Pain', -2);
      await setPointed({ entryIds: [bread.id], pointed: true });
      const grouped = await groupEntries({ entryIds: [book.id, bread.id], accountId, date: '2026-11-30', label: 'Carte', amount: -52 });
      expect(grouped.pointed).toBe(false);
      expect((await linesOf(grouped.id)).map(({ label, pointed }) => ({ label, pointed }))).toEqual([
        { label: 'Livre', pointed: false },
        { label: 'Pain', pointed: true },
      ]);
    });
  });
});

describe('import et prévisions réalisées', () => {
  it('the entries of a statement imported and a forecast realized are not pointed', async () => {
    await runInWorkspace(workspace, async () => {
      const accountId = await account();
      const rent = await entry(accountId, 'Loyer', -800, 'FORECAST');
      await importStatement({ accountId, mapping: null, rows: [{ date: '2026-11-04', label: 'CB BOULANGERIE', amount: -2 }] });
      const realized = await realizeForecast(rent.id, '2026-11-03', { date: '2026-11-05', amount: -800 });
      expect(realized.pointed).toBe(false);
      expect(await prisma.treasuryEntry.count({ where: { pointed: true } })).toBe(0);
      expect(await prisma.treasuryEntry.count({ where: { label: 'CB BOULANGERIE' } })).toBe(1);
    });
  });
});
