import { DEFAULT_RECURRENCE, formatOptionalDay, offsetLinkedMovements, ruleApart } from '@ordo/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/db';
import { createDocument, defaultFields, finalizeDocument } from '../src/services/accounting/accounting-documents';
import { recordPayment } from '../src/services/accounting/document-tracking';
import { updateClientDetails } from '../src/services/accounting/client-parties';
import { updateCompanyProfile } from '../src/services/accounting/company';
import { DEMO_COMPANY_PROFILE, legalIds } from '../prisma/fixtures/accounting';
import { createClient } from '../src/services/projects/clients';
import { createAccount, deleteEntry, realizeForecast, treasuryProjection, updateEntry } from '../src/services/treasury/treasury';
import { groupEntries, moveEntriesIntoSplit } from '../src/services/treasury/treasury-moves';
import { setArchived } from '../src/services/core/archive';
import { createCategory } from '../src/services/treasury/treasury-settings';
import { fromDecimal } from '../src/services/core/decimal';
import { BY_POSITION_ONLY } from '../src/services/core/ordering';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { createEntry, EMPTY_ENTRY, parisAt } from '../prisma/fixtures/factories';
import { freezeAt, freshWorkspace } from './database';

// Entries put into the split of another one, grouped, and forecasts realized as lines
// (`docs/business-rules/finances/treasury.md`, « Mettre dans une répartition », « Grouper », « Réaliser une prévision »).

let workspace: WorkspaceScope;

/** Every month, from the first day of the forecast: its rhythm alone, as stored. */
const MONTHLY = ruleApart({ ...DEFAULT_RECURRENCE, frequency: 'MONTHLY' }).recurrence;

beforeEach(async () => {
  freezeAt(parisAt('2026-11-02', 9));
  workspace = await freshWorkspace();
});

/**
 * An actual entry not split of an account.
 * @param {string} accountId Account.
 * @param {string} label Label.
 * @param {number} amount Signed amount.
 * @param {string} [date] Day. Optional. Default = 3 November 2026.
 * @returns {Promise<{ id: string }>} Entry.
 */
const actual = (accountId: string, label: string, amount: number, date = '2026-11-03') =>
  createEntry({ ...EMPTY_ENTRY, accountId, status: 'ACTUAL', date, label, amount, categoryIds: [], methodId: null });

/**
 * Lines of an entry, in order: label, signed value, own day, occurrence realized.
 * @param {string} entryId Entry.
 * @returns {Promise<object[]>} Lines.
 */
const linesOf = async (entryId: string) =>
  (await prisma.treasuryEntryLine.findMany({ where: { entryId }, orderBy: BY_POSITION_ONLY })).map((line) => ({
    id: line.id,
    label: line.label,
    mode: line.mode,
    value: fromDecimal(line.value),
    date: formatOptionalDay(line.date),
    realizedDate: formatOptionalDay(line.realizedDate),
  }));

/**
 * An account of the workspace.
 * @returns {Promise<string>} Account id.
 */
const account = async () => (await createAccount({ label: 'Compte courant', openingBalance: 0, openingDate: '2026-10-01' })).id;

describe('mettre dans une répartition', () => {
  it('a split entry moved: its lines in amounts (percentages applied), what they leave as a line; the entry deleted', async () => {
    await runInWorkspace(workspace, async () => {
      const accountId = await account();
      const card = await actual(accountId, 'Prélèvement carte', -150, '2026-11-30');
      const shopping = await createEntry({
        ...EMPTY_ENTRY,
        accountId,
        status: 'ACTUAL',
        date: '2026-11-03',
        label: 'Courses',
        amount: -100,
        categoryIds: [],
        methodId: null,
        lines: [
          { label: 'Glace', mode: 'AMOUNT', value: -30, memberId: null, categoryIds: [], contextId: null },
          { label: null, mode: 'PERCENT', value: 50, memberId: null, categoryIds: [], contextId: null },
        ],
      });
      const book = await actual(accountId, 'Livre', -50, '2026-11-30');
      await moveEntriesIntoSplit({ entryIds: [shopping.id, book.id], targetId: card.id });
      expect((await linesOf(card.id)).map(({ label, mode, value, date }) => ({ label, mode, value, date }))).toEqual([
        { label: 'Glace', mode: 'AMOUNT', value: -30, date: '2026-11-03' },
        { label: 'Courses', mode: 'AMOUNT', value: -50, date: '2026-11-03' },
        { label: 'Courses', mode: 'AMOUNT', value: -20, date: '2026-11-03' },
        // Of the day of the target: no own day.
        { label: 'Livre', mode: 'AMOUNT', value: -50, date: null },
      ]);
      expect(await prisma.treasuryEntry.count({ where: { id: { in: [shopping.id, book.id] } } })).toBe(0);
    });
  });

  it('links to the entries moved go to their lines; the target keeps the documents settled, paid still', async () => {
    await runInWorkspace(workspace, async () => {
      const accountId = await account();
      await updateCompanyProfile(DEMO_COMPANY_PROFILE);
      const client = await createClient({ name: 'Boulangerie Martin', color: '#fab005', icon: null });
      await updateClientDetails(client.id, {
        kind: 'COMPANY',
        firstName: null,
        lastName: null,
        address: { lines: ['3 rue de la Paix'], postalCode: '69001', city: 'Lyon', region: '', country: 'FR' },
        email: 'contact@exemple.fr',
        phones: [],
        website: null,
        ...legalIds('84123456'),
        vatNumber: null,
        activityCode: null,
      });
      const invoice = await createDocument('INVOICE', {
        ...(await defaultFields('INVOICE', client.id, '2026-11-02')),
        label: 'Maquettes',
        lines: [{ kind: 'ITEM', label: 'Maquettes', description: null, quantity: 1, unit: 'UNIT', unitPrice: 100, vatRate: 20, discountType: null, discountValue: null }],
      });
      await finalizeDocument(invoice.id);
      await recordPayment(invoice.id, { accountId, date: '2026-11-02', amount: 120, methodId: null });
      const payment = await prisma.treasuryEntry.findFirstOrThrow({ where: { allocations: { some: { documentId: invoice.id } } }, select: { id: true } });
      const refund = await createEntry({ ...EMPTY_ENTRY, accountId, status: 'ACTUAL', date: '2026-11-04', label: 'Remboursement', amount: -20, categoryIds: [], methodId: null, linkedEntryIds: [payment.id] });
      const transfer = await actual(accountId, 'Virement reçu', 200, '2026-11-30');
      await moveEntriesIntoSplit({ entryIds: [payment.id], targetId: transfer.id });
      const [line] = await linesOf(transfer.id);
      const linked = await prisma.treasuryEntryLine.findUniqueOrThrow({ where: { id: line.id }, select: { linkedEntries: { select: { id: true } } } });
      expect(linked.linkedEntries.map((item) => item.id)).toEqual([refund.id]);
      expect(await prisma.treasuryAllocation.count({ where: { entryId: transfer.id, documentId: invoice.id } })).toBe(1);
      const status = await prisma.accountingDocument.findUniqueOrThrow({ where: { id: invoice.id }, select: { trackingStatus: { select: { category: true } } } });
      expect(status.trackingStatus?.category).toBe('PAID');
    });
  });

  it('refuses a forecast, an archived target, a repeated forecast, the target among those moved; nothing changed on a refusal', async () => {
    await runInWorkspace(workspace, async () => {
      const accountId = await account();
      const card = await actual(accountId, 'Prélèvement carte', -150, '2026-11-30');
      const book = await actual(accountId, 'Livre', -50);
      const forecast = await createEntry({ ...EMPTY_ENTRY, accountId, status: 'FORECAST', date: '2026-11-30', label: 'Prévu', amount: -10, categoryIds: [], methodId: null });
      const repeated = await createEntry({
        ...EMPTY_ENTRY,
        accountId,
        status: 'FORECAST',
        date: '2026-11-05',
        label: 'Loyer',
        amount: -500,
        categoryIds: [],
        methodId: null,
        recurrence: MONTHLY,
      });
      await expect(moveEntriesIntoSplit({ entryIds: [book.id], targetId: forecast.id })).rejects.toThrow('Choisissez un mouvement réel.');
      await expect(moveEntriesIntoSplit({ entryIds: [book.id, card.id], targetId: card.id })).rejects.toThrow('Choisissez un mouvement qui n’est pas parmi ceux déplacés.');
      await expect(moveEntriesIntoSplit({ entryIds: [book.id, repeated.id], targetId: card.id })).rejects.toThrow('Une prévision répétée se réalise par « Réaliser ».');
      await setArchived('TREASURY_ENTRY', [card.id], true);
      await expect(moveEntriesIntoSplit({ entryIds: [book.id], targetId: card.id })).rejects.toThrow('Élément archivé');
      expect(await linesOf(card.id)).toEqual([]);
      expect(await prisma.treasuryEntry.count({ where: { id: book.id } })).toBe(1);
    });
  });
});

describe('grouper', () => {
  it('a mix of actual entries and forecasts is refused; simple forecasts make a forecast', async () => {
    await runInWorkspace(workspace, async () => {
      const accountId = await account();
      const book = await actual(accountId, 'Livre', -50);
      const forecast = await createEntry({ ...EMPTY_ENTRY, accountId, status: 'FORECAST', date: '2026-11-30', label: 'Prévu', amount: -10, categoryIds: [], methodId: null });
      const other = await createEntry({ ...EMPTY_ENTRY, accountId, status: 'FORECAST', date: '2026-12-01', label: 'Prévu 2', amount: -15, categoryIds: [], methodId: null });
      const group = { accountId, date: '2026-12-01', label: 'Carte', amount: -25 };
      await expect(groupEntries({ ...group, entryIds: [book.id, forecast.id] })).rejects.toThrow('Groupez des mouvements réels, ou des prévisions simples.');
      expect(await prisma.treasuryEntry.count({ where: { label: 'Carte' } })).toBe(0);
      const grouped = await groupEntries({ ...group, entryIds: [forecast.id, other.id] });
      expect(grouped.status).toBe('FORECAST');
      expect((await linesOf(grouped.id)).map((line) => [line.label, line.value, line.date])).toEqual([
        ['Prévu', -10, '2026-11-30'],
        ['Prévu 2', -15, null],
      ]);
    });
  });
});

describe('réaliser une prévision dans une répartition', () => {
  it('an occurrence realized by a line is no longer expected; the line removed, it is expected again', async () => {
    await runInWorkspace(workspace, async () => {
      const accountId = await account();
      const card = await actual(accountId, 'Prélèvement carte', -150, '2026-11-30');
      const subscription = await createEntry({
        ...EMPTY_ENTRY,
        accountId,
        status: 'FORECAST',
        date: '2026-11-10',
        label: 'Abonnement',
        amount: -12,
        categoryIds: [],
        methodId: null,
        recurrence: MONTHLY,
      });
      const expected = async () =>
        (await treasuryProjection('2026-11-02', '2026-11-01', '2026-12-31')).items.filter((item) => item.entryId === subscription.id).map((item) => item.occurrenceDate);
      expect(await expected()).toContain('2026-11-10');
      await realizeForecast(subscription.id, '2026-11-10', { date: '2026-11-09', amount: -12 }, card.id);
      const [line] = await linesOf(card.id);
      expect(line).toMatchObject({ label: 'Abonnement', value: -12, date: '2026-11-09', realizedDate: '2026-11-10' });
      expect(await expected()).not.toContain('2026-11-10');
      await expect(realizeForecast(subscription.id, '2026-11-10', { date: '2026-11-09', amount: -12 }, card.id)).rejects.toThrow('Cette occurrence n’est pas attendue.');
      await prisma.treasuryEntryLine.delete({ where: { id: line.id } });
      expect(await expected()).toContain('2026-11-10');
      // The forecast deleted: the lines keep no link.
      await realizeForecast(subscription.id, '2026-12-10', { date: '2026-12-10', amount: -12 }, card.id);
      await deleteEntry(subscription.id);
      expect((await linesOf(card.id)).every((item) => item.realizedDate === null)).toBe(true);
    });
  });
});

describe('copier dans une répartition', () => {
  it('the sources stay untouched; neither links, settled documents nor occurrence realized are copied', async () => {
    await runInWorkspace(workspace, async () => {
      const accountId = await account();
      const card = await actual(accountId, 'Prélèvement carte', -150, '2026-11-30');
      const other = await actual(accountId, 'Remboursement', 20);
      const rent = await createEntry({ ...EMPTY_ENTRY, accountId, status: 'FORECAST', date: '2026-11-05', label: 'Loyer', amount: -40, categoryIds: [], methodId: null, recurrence: MONTHLY });
      const paid = await realizeForecast(rent.id, '2026-11-05', { date: '2026-11-05', amount: -40 });
      await prisma.treasuryEntry.update({ where: { id: paid.id }, data: { note: 'Quittance', links: { connect: { id: other.id } } } });
      await moveEntriesIntoSplit({ entryIds: [paid.id], targetId: card.id, copy: true });
      const [line] = await linesOf(card.id);
      expect(line).toMatchObject({ label: 'Loyer', value: -40, realizedDate: null });
      const copied = await prisma.treasuryEntryLine.findUniqueOrThrow({ where: { id: line.id }, select: { linkedEntries: { select: { id: true } }, links: { select: { id: true } } } });
      expect([copied.linkedEntries, copied.links]).toEqual([[], []]);
      const source = await prisma.treasuryEntry.findUniqueOrThrow({ where: { id: paid.id }, select: { realizedForecastId: true, note: true, links: { select: { id: true } } } });
      expect(source).toEqual({ realizedForecastId: rent.id, note: 'Quittance', links: [{ id: other.id }] });
      expect((await prisma.treasuryEntry.findUniqueOrThrow({ where: { id: card.id } })).note).toBeNull();
    });
  });

  it('into a forecast not repeated; a repeated forecast copied as a line of its amount; a repeated target refused; a mix refused', async () => {
    await runInWorkspace(workspace, async () => {
      const accountId = await account();
      const planned = await createEntry({ ...EMPTY_ENTRY, accountId, status: 'FORECAST', date: '2026-12-30', label: 'Carte prévue', amount: -100, categoryIds: [], methodId: null });
      const subscription = await createEntry({ ...EMPTY_ENTRY, accountId, status: 'FORECAST', date: '2026-11-10', label: 'Abonnement', amount: -12, categoryIds: [], methodId: null, recurrence: MONTHLY });
      await moveEntriesIntoSplit({ entryIds: [subscription.id], targetId: planned.id, copy: true });
      expect((await linesOf(planned.id)).map((line) => [line.label, line.value])).toEqual([['Abonnement', -12]]);
      expect(await prisma.treasuryEntry.count({ where: { id: subscription.id } })).toBe(1);
      const book = await actual(accountId, 'Livre', -50);
      await expect(moveEntriesIntoSplit({ entryIds: [book.id], targetId: subscription.id, copy: true })).rejects.toThrow('Choisissez un mouvement réel ou une prévision non répétée.');
      await expect(groupEntries({ entryIds: [book.id, subscription.id], accountId, date: '2026-12-01', label: 'Carte', amount: -62, copy: true })).rejects.toThrow(
        'Groupez des mouvements réels, ou des prévisions simples.',
      );
    });
  });

  it('a target not split with categories of its own keeps them on what is left of it, a line; nothing is given to the lines; nothing left: refused', async () => {
    await runInWorkspace(workspace, async () => {
      const accountId = await account();
      const category = (await createCategory({ label: 'Carte', parentId: null })).id;
      const card = await createEntry({ ...EMPTY_ENTRY, accountId, status: 'ACTUAL', date: '2026-11-30', label: 'Prélèvement carte', amount: -80, categoryIds: [category], methodId: null });
      const book = await actual(accountId, 'Livre', -50);
      await moveEntriesIntoSplit({ entryIds: [book.id], targetId: card.id });
      const lines = await prisma.treasuryEntryLine.findMany({ where: { entryId: card.id }, orderBy: BY_POSITION_ONLY, select: { label: true, value: true, categories: { select: { id: true } } } });
      expect(lines.map((line) => [line.label, fromDecimal(line.value), line.categories.map((item) => item.id)])).toEqual([
        ['Prélèvement carte', -30, [category]],
        ['Livre', -50, []],
      ]);
      // What is left may be the other way: a line of money in.
      const small = await createEntry({ ...EMPTY_ENTRY, accountId, status: 'ACTUAL', date: '2026-11-30', label: 'Carte 3', amount: -500, categoryIds: [category], methodId: null });
      const big = await actual(accountId, 'Ordinateur', -600);
      await moveEntriesIntoSplit({ entryIds: [big.id], targetId: small.id });
      const [kept] = await linesOf(small.id);
      expect([kept.label, kept.value]).toEqual(['Carte 3', 100]);
      const full = await createEntry({ ...EMPTY_ENTRY, accountId, status: 'ACTUAL', date: '2026-11-30', label: 'Carte 2', amount: -50, categoryIds: [category], methodId: null });
      const other = await actual(accountId, 'Autre livre', -50);
      await expect(moveEntriesIntoSplit({ entryIds: [other.id], targetId: full.id })).rejects.toThrow(
        'Le reste de « Carte 2 » serait nul : ses catégories, son contexte ou son projet n’auraient plus de ligne. Retirez-les d’abord.',
      );
    });
  });
});

describe('liens d’une prévision simple réalisée', () => {
  it('go to the new actual entry, or to the line taking it', async () => {
    await runInWorkspace(workspace, async () => {
      const accountId = await account();
      const expense = await actual(accountId, 'Frais avancés', -30);
      /**
       * A compensation of the expense, as a simple forecast linked to it.
       * @returns {Promise<{ id: string }>} Forecast.
       */
      const compensation = () =>
        createEntry({ ...EMPTY_ENTRY, accountId, status: 'FORECAST', date: '2026-11-20', label: 'Compensation : Frais avancés', amount: 30, categoryIds: [], methodId: null, linkedEntryIds: [expense.id] });
      const realized = await realizeForecast((await compensation()).id, '2026-11-20', { date: '2026-11-21', amount: 30 });
      const linksOf = await prisma.treasuryEntry.findUniqueOrThrow({ where: { id: realized.id }, select: { links: { select: { id: true } } } });
      expect(linksOf.links).toEqual([{ id: expense.id }]);
      const transfer = await actual(accountId, 'Virement reçu', 30, '2026-11-30');
      await realizeForecast((await compensation()).id, '2026-11-20', { date: '2026-11-21', amount: 30 }, transfer.id);
      const [line] = await linesOf(transfer.id);
      const lineLinks = await prisma.treasuryEntryLine.findUniqueOrThrow({ where: { id: line.id }, select: { linkedEntries: { select: { id: true } } } });
      expect(lineLinks.linkedEntries).toEqual([{ id: expense.id }]);
    });
  });

  it('a compensation of a line: linked to the line from the new entry; realized, the actual entry keeps the link', async () => {
    await runInWorkspace(workspace, async () => {
      const accountId = await account();
      const shopping = await createEntry({
        ...EMPTY_ENTRY,
        accountId,
        status: 'ACTUAL',
        date: '2026-11-03',
        label: 'Courses',
        amount: -50,
        categoryIds: [],
        methodId: null,
        lines: [{ label: 'Pour Paul', mode: 'AMOUNT', value: -20, memberId: null, categoryIds: [], contextId: null }],
      });
      const [line] = await linesOf(shopping.id);
      const forecast = await createEntry({ ...EMPTY_ENTRY, accountId, status: 'FORECAST', date: '2026-11-20', label: 'Compensation : Pour Paul', amount: 20, categoryIds: [], methodId: null, linkedLineIds: [line.id] });
      const lineLinksOf = async (id: string) => (await prisma.treasuryEntry.findUniqueOrThrow({ where: { id }, select: { linkedByLines: { select: { id: true } } } })).linkedByLines;
      expect(await lineLinksOf(forecast.id)).toEqual([{ id: line.id }]);
      const realized = await realizeForecast(forecast.id, '2026-11-20', { date: '2026-11-21', amount: 20 });
      expect(await lineLinksOf(realized.id)).toEqual([{ id: line.id }]);
    });
  });

  it('a compensation of a split entry, split in mirror: each line linked to its own; realized, the lines of the actual entry keep them and offset', async () => {
    await runInWorkspace(workspace, async () => {
      const accountId = await account();
      const shopping = await createEntry({
        ...EMPTY_ENTRY,
        accountId,
        status: 'ACTUAL',
        date: '2026-11-03',
        label: 'Courses',
        amount: -100,
        categoryIds: [],
        methodId: null,
        lines: [
          { label: 'Pour Paul', mode: 'AMOUNT', value: -60, memberId: null, categoryIds: [], contextId: null },
          { label: 'Avoir', mode: 'AMOUNT', value: 5, memberId: null, categoryIds: [], contextId: null },
        ],
      });
      const [paul, refund] = await linesOf(shopping.id);
      // As the form sends it: one opposite line per line, linked to it, and what they leave (−45 €) unlinked.
      const forecast = await createEntry({
        ...EMPTY_ENTRY,
        accountId,
        status: 'FORECAST',
        date: '2026-12-08',
        label: 'Compensation : Courses',
        amount: 100,
        categoryIds: [],
        methodId: null,
        lines: [
          { label: 'Pour Paul', mode: 'AMOUNT', value: 60, memberId: null, categoryIds: [], contextId: null, linkedLineIds: [paul.id] },
          { label: 'Avoir', mode: 'AMOUNT', value: -5, memberId: null, categoryIds: [], contextId: null, linkedLineIds: [refund.id] },
          { label: 'Courses', mode: 'AMOUNT', value: 45, memberId: null, categoryIds: [], contextId: null },
        ],
      });
      /**
       * Lines of an entry with the lines they are linked to (either side).
       * @param {string} entryId Entry.
       * @returns {Promise<{ id: string, amount: number, linked: string[] }[]>} Lines.
       */
      const linkedLinesOf = async (entryId: string) =>
        (
          await prisma.treasuryEntryLine.findMany({
            where: { entryId },
            orderBy: BY_POSITION_ONLY,
            select: { id: true, value: true, links: { select: { id: true } }, linkedBy: { select: { id: true } } },
          })
        ).map((line) => ({ id: line.id, amount: fromDecimal(line.value), linked: [...line.links, ...line.linkedBy].map((other) => other.id) }));
      expect((await linkedLinesOf(forecast.id)).map((line) => line.linked)).toEqual([[paul.id], [refund.id], []]);
      const realized = await realizeForecast(forecast.id, '2026-12-08', { date: '2026-12-09', amount: 100 });
      const mirror = await linkedLinesOf(realized.id);
      expect(mirror.map((line) => [line.amount, line.linked])).toEqual([
        [60, [paul.id]],
        [-5, [refund.id]],
        [45, []],
      ]);
      // Line by line, linked money in and out offset each other; what is not split, unlinked, keeps its amount.
      const source = await linkedLinesOf(shopping.id);
      const remaining = offsetLinkedMovements([...source, ...mirror].map((line) => ({ id: line.id, amount: line.amount, linkedIds: line.linked, period: 'all' })));
      expect([...source, ...mirror].map((line) => remaining.get(line.id))).toEqual([0, 0, 0, 0, 45]);
    });
  });
});

describe('liens entre lignes d’un même mouvement', () => {
  it('a line linked to another line of its entry, given on one side only: kept once the entry is saved', async () => {
    await runInWorkspace(workspace, async () => {
      const accountId = await account();
      const shopping = await createEntry({
        ...EMPTY_ENTRY,
        accountId,
        status: 'ACTUAL',
        date: '2026-11-03',
        label: 'Courses',
        amount: -100,
        categoryIds: [],
        methodId: null,
        lines: [
          { label: 'Avancé', mode: 'AMOUNT', value: -60, memberId: null, categoryIds: [], contextId: null },
          { label: 'Remboursé', mode: 'AMOUNT', value: 20, memberId: null, categoryIds: [], contextId: null },
        ],
      });
      const [first, second] = await linesOf(shopping.id);
      const line = (id: string, label: string, value: number, linkedLineIds: string[]) => ({ id, label, mode: 'AMOUNT' as const, value, memberId: null, categoryIds: [], contextId: null, linkedLineIds });
      await updateEntry(shopping.id, { lines: [line(first.id, 'Avancé', -60, [second.id]), line(second.id, 'Remboursé', 20, [])] });
      const links = await prisma.treasuryEntryLine.count({ where: { entryId: shopping.id, links: { some: { entryId: shopping.id } } } });
      expect(links).toBe(1);
      // Given on both sides (as the screen sends them back): still once.
      await updateEntry(shopping.id, { lines: [line(first.id, 'Avancé', -60, [second.id]), line(second.id, 'Remboursé', 20, [first.id])] });
      expect(await prisma.treasuryEntryLine.count({ where: { entryId: shopping.id, links: { some: { entryId: shopping.id } } } })).toBe(1);
      // Removed on both sides (as the screen sends it, `symmetricLinks`): gone.
      await updateEntry(shopping.id, { lines: [line(first.id, 'Avancé', -60, []), line(second.id, 'Remboursé', 20, [])] });
      expect(await prisma.treasuryEntryLine.count({ where: { entryId: shopping.id, links: { some: { entryId: shopping.id } } } })).toBe(0);
    });
  });
});

