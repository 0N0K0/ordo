import { DEFAULT_RECURRENCE, formatDay, ruleApart } from '@ordo/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/db';
import { createAccount, realizeForecast, updateEntry, updateLine } from '../src/services/treasury/treasury';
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

/** « Tous les mois » from its first day, as stored. */
const MONTHLY = ruleApart({ ...DEFAULT_RECURRENCE, frequency: 'MONTHLY' }).recurrence;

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
 * Occurrences pointed of a repeated forecast.
 * @param {string} entryId Forecast.
 * @returns {Promise<string[]>} Days of the rule, in order.
 */
const pointedDays = async (entryId: string) => (await prisma.treasuryPointedOccurrence.findMany({ where: { entryId }, orderBy: { day: 'asc' } })).map((row) => formatDay(row.day));

/**
 * Occurrences in which the part of a line of a repeated forecast is pointed.
 * @param {string} lineId Line.
 * @returns {Promise<string[]>} Days of the rule, in order.
 */
const pointedLineDays = async (lineId: string) => (await prisma.treasuryPointedLineOccurrence.findMany({ where: { lineId }, orderBy: { day: 'asc' } })).map((row) => formatDay(row.day));

/**
 * A forecast « Loyer + charges » of −900 € from 5 November 2026: a line « Loyer » of −800 €, −100 € not split.
 * @param {string} accountId Account.
 * @param {unknown} recurrence Its repetition (none: a simple forecast).
 * @returns {Promise<{ id: string }>} Forecast.
 */
const forecast = (accountId: string, recurrence: typeof MONTHLY | null) =>
  createEntry({
    ...EMPTY_ENTRY,
    accountId,
    status: 'FORECAST',
    date: '2026-11-05',
    label: 'Loyer + charges',
    amount: -900,
    categoryIds: [],
    methodId: null,
    recurrence,
    lines: [{ label: 'Loyer', mode: 'AMOUNT', value: -800, memberId: null, categoryIds: [], contextId: null }],
  });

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

  it('a simple forecast and its lines are pointed as they are; a repeated one as a whole, an occurrence of an actual entry, an archived entry: refused, nothing changed', async () => {
    await runInWorkspace(workspace, async () => {
      const accountId = await account();
      const rent = await forecast(accountId, null);
      const [line] = await linesOf(rent.id);
      expect(await setPointed({ entryIds: [rent.id], lineIds: [line.id], pointed: true })).toEqual([rent.id]);
      expect(await pointedEntry(rent.id)).toBe(true);
      expect((await linesOf(rent.id)).map((item) => item.pointed)).toEqual([true]);
      const repeated = await forecast(accountId, MONTHLY);
      const [repeatedLine] = await linesOf(repeated.id);
      const bread = await entry(accountId, 'Pain', -2);
      await expect(setPointed({ entryIds: [bread.id, repeated.id], pointed: true })).rejects.toThrow('Une prévision répétée se pointe occurrence par occurrence.');
      await expect(setPointed({ entryIds: [bread.id], lineIds: [repeatedLine.id], pointed: true })).rejects.toThrow('Une prévision répétée se pointe occurrence par occurrence.');
      await expect(setPointed({ entryIds: [bread.id], occurrences: [{ entryId: rent.id, day: '2026-11-05' }], pointed: true })).rejects.toThrow('Seule une prévision répétée se pointe par occurrence.');
      // All or nothing: the occurrence given with an entry refused is not pointed either.
      await expect(setPointed({ entryIds: [repeated.id], occurrences: [{ entryId: repeated.id, day: '2026-11-05' }], pointed: true })).rejects.toThrow();
      expect(await pointedEntry(bread.id)).toBe(false);
      expect(await pointedDays(repeated.id)).toEqual([]);
      await setArchived('TREASURY_ENTRY', [bread.id], true);
      await expect(setPointed({ entryIds: [bread.id], pointed: true })).rejects.toThrow(ARCHIVED_MESSAGE);
      await expect(setPointed({ entryIds: [], pointed: true })).rejects.toThrow();
    });
  });

  it('the database refuses a pointed repeated forecast', async () => {
    await runInWorkspace(workspace, async () => {
      const accountId = await account();
      const bread = await entry(accountId, 'Pain', -2);
      await prisma.treasuryEntry.update({ where: { id: bread.id }, data: { status: 'FORECAST', pointed: true } });
      await expect(prisma.treasuryEntry.update({ where: { id: bread.id }, data: { recurrence: MONTHLY } })).rejects.toThrow();
    });
  });
});

describe('occurrences d’une prévision répétée', () => {
  it('pointing an occurrence points it alone: neither the series nor the other occurrences; unpointing it leaves the others pointed', async () => {
    await runInWorkspace(workspace, async () => {
      const accountId = await account();
      const rent = await forecast(accountId, MONTHLY);
      expect(await setPointed({ occurrences: [{ entryId: rent.id, day: '2026-12-05' }], pointed: true })).toEqual([rent.id]);
      expect(await pointedDays(rent.id)).toEqual(['2026-12-05']);
      expect(await pointedEntry(rent.id)).toBe(false);
      await setPointed({ occurrences: [{ entryId: rent.id, day: '2026-11-05' }, { entryId: rent.id, day: '2027-01-05' }], pointed: true });
      expect(await pointedDays(rent.id)).toEqual(['2026-11-05', '2026-12-05', '2027-01-05']);
      await setPointed({ occurrences: [{ entryId: rent.id, day: '2026-12-05' }], pointed: false });
      expect(await pointedDays(rent.id)).toEqual(['2026-11-05', '2027-01-05']);
      // Its lines are not pointed with it, and each part of a line in an occurrence apart.
      const [line] = await linesOf(rent.id);
      expect(await pointedLineDays(line.id)).toEqual([]);
      await setPointed({ lineOccurrences: [{ lineId: line.id, day: '2027-01-05' }], pointed: true });
      expect(await pointedLineDays(line.id)).toEqual(['2027-01-05']);
      expect((await linesOf(rent.id)).map((item) => item.pointed)).toEqual([false]);
    });
  });

  it('an occurrence not expected (not a day of its rule, « annulée ») is not pointed', async () => {
    await runInWorkspace(workspace, async () => {
      const accountId = await account();
      const rent = await forecast(accountId, MONTHLY);
      await expect(setPointed({ occurrences: [{ entryId: rent.id, day: '2026-12-06' }], pointed: true })).rejects.toThrow('Cette occurrence n’est pas attendue.');
      await updateEntry(rent.id, { exceptions: [{ date: '2026-12-05', kind: 'CANCELLED' }] });
      await expect(setPointed({ occurrences: [{ entryId: rent.id, day: '2026-12-05' }], pointed: true })).rejects.toThrow('Cette occurrence n’est pas attendue.');
    });
  });

  it('a change of the series unpoints the occurrences whose amount changes, or no longer taking place; the others stay', async () => {
    await runInWorkspace(workspace, async () => {
      const accountId = await account();
      const rent = await forecast(accountId, MONTHLY);
      const [line] = await linesOf(rent.id);
      await updateEntry(rent.id, { exceptions: [{ date: '2027-01-05', kind: 'MOVED', amount: -950 }] });
      await setPointed({ occurrences: ['2026-11-05', '2026-12-05', '2027-01-05'].map((day) => ({ entryId: rent.id, day })), pointed: true });
      await setPointed({ lineOccurrences: [{ lineId: line.id, day: '2026-12-05' }], pointed: true });
      await updateEntry(rent.id, { label: 'Loyer du studio' });
      expect(await pointedDays(rent.id)).toEqual(['2026-11-05', '2026-12-05', '2027-01-05']);
      // The amount of the series: the occurrence « modifiée » keeps its own; the line in amount keeps its part.
      await updateEntry(rent.id, { amount: -1000 });
      expect(await pointedDays(rent.id)).toEqual(['2027-01-05']);
      expect(await pointedLineDays(line.id)).toEqual(['2026-12-05']);
      // An occurrence cancelled: no longer pointed, nor the part of its lines.
      await setPointed({ occurrences: [{ entryId: rent.id, day: '2026-12-05' }], pointed: true });
      await updateEntry(rent.id, { exceptions: [{ date: '2027-01-05', kind: 'MOVED', amount: -950 }, { date: '2026-12-05', kind: 'CANCELLED' }] });
      expect(await pointedDays(rent.id)).toEqual(['2027-01-05']);
      expect(await pointedLineDays(line.id)).toEqual([]);
      // No longer repeated: none of its occurrences.
      await updateEntry(rent.id, { recurrence: null });
      expect(await pointedDays(rent.id)).toEqual([]);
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

  it('turned forecast, it stays pointed (still what is on the statement); repeated, it and its lines no longer are', async () => {
    await runInWorkspace(workspace, async () => {
      const accountId = await account();
      const withdrawal = await card(accountId);
      const lineIds = (await linesOf(withdrawal.id)).map((line) => line.id);
      await setPointed({ entryIds: [withdrawal.id], lineIds, pointed: true });
      await updateEntry(withdrawal.id, { status: 'FORECAST' });
      expect(await pointedEntry(withdrawal.id)).toBe(true);
      expect((await linesOf(withdrawal.id)).map((line) => line.pointed)).toEqual([true, true]);
      await updateEntry(withdrawal.id, { status: 'ACTUAL' });
      expect(await pointedEntry(withdrawal.id)).toBe(true);
      await updateEntry(withdrawal.id, { status: 'FORECAST', recurrence: MONTHLY });
      expect(await pointedEntry(withdrawal.id)).toBe(false);
      expect((await linesOf(withdrawal.id)).map((line) => line.pointed)).toEqual([false, false]);
    });
  });

  it('a simple forecast: its amount or its day changed, no longer pointed', async () => {
    await runInWorkspace(workspace, async () => {
      const accountId = await account();
      const rent = await entry(accountId, 'Loyer', -800, 'FORECAST');
      for (const change of [{ amount: -850 }, { date: '2026-11-06' }]) {
        await setPointed({ entryIds: [rent.id], pointed: true });
        expect((await updateEntry(rent.id, change)).pointed).toBe(false);
      }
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

describe('réaliser une prévision pointée', () => {
  it('a simple forecast pointed, realized on its day and for its amount: the actual entry is pointed; otherwise not', async () => {
    await runInWorkspace(workspace, async () => {
      const accountId = await account();
      const rent = await entry(accountId, 'Loyer', -800, 'FORECAST');
      await setPointed({ entryIds: [rent.id], pointed: true });
      expect((await realizeForecast(rent.id, '2026-11-03', { date: '2026-11-03', amount: -800 })).pointed).toBe(true);
      const other = await entry(accountId, 'Loyer', -800, 'FORECAST');
      await setPointed({ entryIds: [other.id], pointed: true });
      expect((await realizeForecast(other.id, '2026-11-03', { date: '2026-11-03', amount: -810 })).pointed).toBe(false);
    });
  });

  it('an occurrence pointed, realized: the actual entry is pointed, the occurrence no longer, the other occurrences stay pointed', async () => {
    await runInWorkspace(workspace, async () => {
      const accountId = await account();
      const rent = await createEntry({ ...EMPTY_ENTRY, accountId, status: 'FORECAST', date: '2026-11-05', label: 'Loyer', amount: -800, categoryIds: [], methodId: null, recurrence: MONTHLY });
      await setPointed({ occurrences: [{ entryId: rent.id, day: '2026-11-05' }, { entryId: rent.id, day: '2026-12-05' }], pointed: true });
      expect((await realizeForecast(rent.id, '2026-11-05', { date: '2026-11-05', amount: -800 })).pointed).toBe(true);
      expect(await pointedDays(rent.id)).toEqual(['2026-12-05']);
      // Paid on another day: no longer what was ticked off.
      expect((await realizeForecast(rent.id, '2026-12-05', { date: '2026-12-07', amount: -800 })).pointed).toBe(false);
      expect(await pointedDays(rent.id)).toEqual([]);
    });
  });

  it('a split occurrence realized: each line keeps the pointing of its part in it, the new entry that of the occurrence', async () => {
    await runInWorkspace(workspace, async () => {
      const accountId = await account();
      const rent = await forecast(accountId, MONTHLY);
      const [line] = await linesOf(rent.id);
      await setPointed({ lineOccurrences: [{ lineId: line.id, day: '2026-11-05' }], pointed: true });
      await setPointed({ occurrences: [{ entryId: rent.id, day: '2026-11-05' }], pointed: true });
      const realized = await realizeForecast(rent.id, '2026-11-05', { date: '2026-11-05', amount: -900 });
      expect(realized.pointed).toBe(true);
      expect((await linesOf(realized.id)).map(({ label, pointed }) => ({ label, pointed }))).toEqual([
        { label: 'Loyer', pointed: true },
        { label: 'Loyer + charges', pointed: true },
      ]);
      expect(await pointedLineDays(line.id)).toEqual([]);
      expect(await pointedDays(rent.id)).toEqual([]);
    });
  });

  it('one part of an occurrence realized alone: the new entry is not pointed, the occurrence stays pointed', async () => {
    await runInWorkspace(workspace, async () => {
      const accountId = await account();
      const rent = await forecast(accountId, MONTHLY);
      await setPointed({ occurrences: [{ entryId: rent.id, day: '2026-11-05' }], pointed: true });
      const realized = await realizeForecast(rent.id, '2026-11-05', { date: '2026-11-05', amount: -100 }, null, { lineIds: [], rest: true });
      expect(realized.pointed).toBe(false);
      expect(await pointedDays(rent.id)).toEqual(['2026-11-05']);
    });
  });

  it('the part of a line already realized is not pointed in that occurrence', async () => {
    await runInWorkspace(workspace, async () => {
      const accountId = await account();
      const rent = await forecast(accountId, MONTHLY);
      const [line] = await linesOf(rent.id);
      await realizeForecast(rent.id, '2026-11-05', { date: '2026-11-05', amount: -800 }, null, { lineIds: [line.id], rest: false });
      await expect(setPointed({ lineOccurrences: [{ lineId: line.id, day: '2026-11-05' }], pointed: true })).rejects.toThrow('Cette occurrence n’est pas attendue.');
      await setPointed({ occurrences: [{ entryId: rent.id, day: '2026-11-05' }], pointed: true });
      expect(await pointedDays(rent.id)).toEqual(['2026-11-05']);
    });
  });

  it('a simple forecast realized into an actual entry: its line keeps its pointing', async () => {
    await runInWorkspace(workspace, async () => {
      const accountId = await account();
      const target = await entry(accountId, 'Prélèvement carte', -150);
      const rent = await entry(accountId, 'Loyer', -800, 'FORECAST');
      await setPointed({ entryIds: [rent.id], pointed: true });
      await realizeForecast(rent.id, '2026-11-03', { date: '2026-11-03', amount: -800 }, target.id);
      expect((await linesOf(target.id)).find((line) => line.label === 'Loyer')?.pointed).toBe(true);
    });
  });

  it('a simple split forecast realized in part: no longer pointed (its amount changed), its line left keeps its own', async () => {
    await runInWorkspace(workspace, async () => {
      const accountId = await account();
      const rent = await forecast(accountId, null);
      const [line] = await linesOf(rent.id);
      await setPointed({ entryIds: [rent.id], lineIds: [line.id], pointed: true });
      await realizeForecast(rent.id, '2026-11-05', { date: '2026-11-05', amount: -100 }, null, { lineIds: [], rest: true });
      expect(await pointedEntry(rent.id)).toBe(false);
      expect((await linesOf(rent.id)).map((item) => item.pointed)).toEqual([true]);
    });
  });

  it('a statement imported realizing a forecast pointed, on its day and of its amount: pointed', async () => {
    await runInWorkspace(workspace, async () => {
      const accountId = await account();
      const rent = await entry(accountId, 'Loyer', -800, 'FORECAST');
      await setPointed({ entryIds: [rent.id], pointed: true });
      await importStatement({ accountId, mapping: null, rows: [{ date: '2026-11-03', label: 'PRLV LOYER', amount: -800, forecastId: rent.id }] });
      expect(await prisma.treasuryEntry.count({ where: { pointed: true, status: 'ACTUAL' } })).toBe(1);
    });
  });
});

describe('lignes et répétition d’une prévision répétée', () => {
  it('a line of a repeated forecast whose amount changes: its part unpointed in the occurrences; turned actual, no occurrence pointed', async () => {
    await runInWorkspace(workspace, async () => {
      const accountId = await account();
      const rent = await forecast(accountId, MONTHLY);
      const [line] = await linesOf(rent.id);
      await setPointed({ lineOccurrences: [{ lineId: line.id, day: '2026-11-05' }], occurrences: [{ entryId: rent.id, day: '2026-11-05' }], pointed: true });
      await updateLine(line.id, { label: 'Loyer seul' });
      expect(await pointedLineDays(line.id)).toEqual(['2026-11-05']);
      await updateLine(line.id, { value: -750 });
      expect(await pointedLineDays(line.id)).toEqual([]);
      // The occurrence keeps its pointing: its amount did not change.
      expect(await pointedDays(rent.id)).toEqual(['2026-11-05']);
      await updateEntry(rent.id, { status: 'ACTUAL', recurrence: null });
      expect(await pointedDays(rent.id)).toEqual([]);
      expect(await pointedEntry(rent.id)).toBe(false);
    });
  });
});
