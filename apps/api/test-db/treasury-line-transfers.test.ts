import { DEFAULT_RECURRENCE, DRAFT_MOVED_MESSAGE, formatOptionalDay, REPEATED_LINES_KEPT, ruleApart } from '@ordo/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/db';
import { createAccount, createEntry as createTreasuryEntry } from '../src/services/treasury/treasury';
import { duplicateLines, LINES_OF_ONE_ENTRY, NIL_LINES, SAME_ENTRY, transferLines, transferLinesToNewEntry } from '../src/services/treasury/treasury-line-transfers';
import { createCard } from '../src/services/treasury/treasury-cards';
import { setPointed } from '../src/services/treasury/treasury-pointing';
import { createCounterparty, createPaymentMethod } from '../src/services/treasury/treasury-settings';
import { saveContext, saveRelation } from '../src/services/treasury/treasury-team';
import { setArchived } from '../src/services/workspaces/archive';
import { fromDecimal } from '../src/services/core/decimal';
import { BY_POSITION_ONLY } from '../src/services/core/ordering';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { createEntry, demoCategory, EMPTY_ENTRY, parisAt, projectFactory } from '../prisma/fixtures/factories';
import { freezeAt, freshWorkspace } from './database';

// Lines of a split transferred to another entry, new or existing (`docs/business-rules/finances/treasury.md`,
// « Transférer des lignes »).

let workspace: WorkspaceScope;

beforeEach(async () => {
  freezeAt(parisAt('2026-11-02', 9));
  workspace = await freshWorkspace();
});

/**
 * Runs a function in the workspace of the test.
 * @param {() => Promise<T>} fn Function.
 * @returns {Promise<T>} Its result.
 */
const inWorkspace = <T>(fn: () => Promise<T>): Promise<T> => runInWorkspace(workspace, fn);

/** A line of no member, category nor context, in amount. */
const LINE = { mode: 'AMOUNT' as const, memberId: null, categoryIds: [], contextId: null };

/**
 * An account of the workspace.
 * @param {string} [label] Label. Optional. Default = « Compte courant ».
 * @returns {Promise<string>} Account id.
 */
const account = async (label = 'Compte courant') => (await createAccount({ label, openingBalance: 0, openingDate: '2026-10-01' })).id;

/**
 * An entry not split.
 * @param {string} accountId Account.
 * @param {string} label Label.
 * @param {number} amount Signed amount.
 * @param {object} [fields] Other fields. Optional. Default = an actual entry of 3 November 2026.
 * @returns {Promise<{ id: string }>} Entry.
 */
const entry = (accountId: string, label: string, amount: number, fields: object = {}) =>
  createEntry({ ...EMPTY_ENTRY, accountId, status: 'ACTUAL', date: '2026-11-03', label, amount, categoryIds: [], methodId: null, ...fields });

/**
 * Lines of an entry, in order, as stored.
 * @param {string} entryId Entry.
 * @returns {Promise<object[]>} Lines.
 */
const linesOf = (entryId: string) => prisma.treasuryEntryLine.findMany({ where: { entryId }, orderBy: BY_POSITION_ONLY, include: { categories: true, links: true, linkedBy: true, linkedEntries: true } });

/**
 * « Courses » −100 € on 3 November: « Glace » −30 € (for a relation, lent, of a category, a context, a project, a
 * counterparty, a link, its own day), 20 %, « Pain » −10 €; the rest (−40 €) not split.
 * @returns {Promise<object>} Ids.
 */
async function shopping() {
  const accountId = await account();
  const categoryId = await demoCategory('TREASURY', 'Alimentation', null);
  const relation = await saveRelation(null, { name: 'Lucie' });
  const context = await saveContext(null, { label: 'Vacances', color: '#40c057' });
  const project = await projectFactory.create({ label: 'Rénovation' });
  const counterparty = await createCounterparty({ name: 'Glacier', note: null });
  const origin = await entry(accountId, 'Courses', -100, {
    lines: [
      {
        ...LINE,
        label: 'Glace',
        value: -30,
        relationId: relation.id,
        loan: true,
        categoryIds: [categoryId],
        contextId: context.id,
        projectId: project.id,
        counterpartyId: counterparty.id,
        url: 'https://glace.example',
        date: '2026-10-30',
      },
      { ...LINE, label: null, mode: 'PERCENT', value: 20 },
      { ...LINE, label: 'Pain', value: -10 },
    ],
  });
  const [ice, share, bread] = await linesOf(origin.id);
  return { accountId, categoryId, relationId: relation.id, contextId: context.id, projectId: project.id, counterpartyId: counterparty.id, origin, ice, share, bread };
}

describe('transférer des lignes vers un nouveau mouvement', () => {
  it('the lines become its split with all they carry, its amount their total; the origin keeps its amount and pointing', async () => {
    await inWorkspace(async () => {
      const scene = await shopping();
      const other = await entry(scene.accountId, 'Remboursement', 30, { lines: [{ ...LINE, label: 'Lucie', value: 30 }] });
      const [refund] = await linesOf(other.id);
      // « Glace » linked to a line of another entry, the 20 % to « Pain » (staying), « Pain » to nothing else.
      await prisma.treasuryLineLink.create({ data: { fromId: scene.ice.id, toId: refund.id } });
      await prisma.treasuryLineLink.create({ data: { fromId: scene.bread.id, toId: scene.share.id } });
      await setPointed({ entryIds: [scene.origin.id], lineIds: [scene.ice.id], pointed: true });
      const created = await transferLinesToNewEntry({ lineIds: [scene.ice.id, scene.share.id], accountId: scene.accountId, date: '2026-11-10', label: 'Glacier' });
      expect({ status: created.status, amount: fromDecimal(created.amount), label: created.label, cardId: created.cardId }).toEqual({ status: 'ACTUAL', amount: -50, label: 'Glacier', cardId: null });
      const [ice, share, ...none] = await linesOf(created.id);
      expect(none).toEqual([]);
      expect({
        label: ice.label,
        mode: ice.mode,
        value: fromDecimal(ice.value),
        relationId: ice.relationId,
        loan: ice.loan,
        categoryIds: ice.categories.map((row) => row.categoryId),
        contextId: ice.contextId,
        projectId: ice.projectId,
        counterpartyId: ice.counterpartyId,
        url: ice.url,
        date: formatOptionalDay(ice.date),
        pointed: ice.pointed,
      }).toEqual({
        label: 'Glace',
        mode: 'AMOUNT',
        value: -30,
        relationId: scene.relationId,
        loan: true,
        categoryIds: [scene.categoryId],
        contextId: scene.contextId,
        projectId: scene.projectId,
        counterpartyId: scene.counterpartyId,
        url: 'https://glace.example',
        date: '2026-10-30',
        pointed: true,
      });
      // The percentage applied to the origin, its label and day those of the origin.
      expect({ label: share.label, mode: share.mode, value: fromDecimal(share.value), date: formatOptionalDay(share.date) }).toEqual({ label: 'Courses', mode: 'AMOUNT', value: -20, date: '2026-11-03' });
      // Their links kept: to the line of another entry, to the line staying in the origin.
      expect([...ice.links.map((link) => link.toId), ...ice.linkedBy.map((link) => link.fromId)]).toEqual([refund.id]);
      expect([...share.links.map((link) => link.toId), ...share.linkedBy.map((link) => link.fromId)]).toEqual([scene.bread.id]);
      const origin = await prisma.treasuryEntry.findUniqueOrThrow({ where: { id: scene.origin.id } });
      expect({ amount: fromDecimal(origin.amount), pointed: origin.pointed }).toEqual({ amount: -100, pointed: true });
      expect((await linesOf(scene.origin.id)).map((line) => line.id)).toEqual([scene.bread.id]);
    });
  });

  it('on a card: its account and payment method those of the card; a forecast gives a forecast', async () => {
    await inWorkspace(async () => {
      const scene = await shopping();
      const cardAccount = await account('Banque de la carte');
      const method = await createPaymentMethod({ label: 'Carte', incoming: true, outgoing: true });
      const card = await createCard({ label: 'Visa', accountId: cardAccount, methodId: method.id, debitDay: 5 });
      const created = await transferLinesToNewEntry({ lineIds: [scene.bread.id], accountId: scene.accountId, date: '2026-11-03', label: 'Boulangerie', cardId: card.id, debitMonth: '2026-12' });
      expect({ accountId: created.accountId, methodId: created.methodId, cardId: created.cardId, amount: fromDecimal(created.amount) }).toEqual({
        accountId: cardAccount,
        methodId: method.id,
        cardId: card.id,
        amount: -10,
      });
      const forecast = await entry(scene.accountId, 'Courses prévues', -50, { status: 'FORECAST', lines: [{ ...LINE, label: 'Lait', value: -5 }] });
      const [milk] = await linesOf(forecast.id);
      expect((await transferLinesToNewEntry({ lineIds: [milk.id], accountId: scene.accountId, date: '2026-11-04', label: 'Lait' })).status).toBe('FORECAST');
    });
  });

  it('refuses lines summing to nothing (an entry is never nil)', async () => {
    await inWorkspace(async () => {
      const accountId = await account();
      const origin = await entry(accountId, 'Courses', -100, { lines: [{ ...LINE, label: 'Rien', value: 0 }] });
      const [nothing] = await linesOf(origin.id);
      await expect(transferLinesToNewEntry({ lineIds: [nothing.id], accountId, date: '2026-11-03', label: 'Rien' })).rejects.toThrow(NIL_LINES);
      expect(await linesOf(origin.id)).toHaveLength(1);
    });
  });
});

describe('transférer des lignes vers un mouvement existant', () => {
  it('the lines go after its own, both entries keep their amount; a target not split keeps its categories on a line of its own', async () => {
    await inWorkspace(async () => {
      const scene = await shopping();
      const target = await entry(scene.accountId, 'Relevé', -200, { categoryIds: [scene.categoryId] });
      await transferLines({ lineIds: [scene.ice.id], targetId: target.id });
      const lines = await linesOf(target.id);
      expect(lines.map((line) => ({ label: line.label, value: fromDecimal(line.value), categoryIds: line.categories.map((row) => row.categoryId), relationId: line.relationId }))).toEqual([
        { label: 'Relevé', value: -170, categoryIds: [scene.categoryId], relationId: null },
        { label: 'Glace', value: -30, categoryIds: [scene.categoryId], relationId: scene.relationId },
      ]);
      expect(fromDecimal((await prisma.treasuryEntry.findUniqueOrThrow({ where: { id: target.id } })).amount)).toBe(-200);
      // The origin keeps its amount: what « Glace » split is not split any more.
      expect(fromDecimal((await prisma.treasuryEntry.findUniqueOrThrow({ where: { id: scene.origin.id } })).amount)).toBe(-100);
      expect((await linesOf(scene.origin.id)).map((line) => line.id)).toEqual([scene.share.id, scene.bread.id]);
    });
  });

  it('a link to the target as a whole is dropped (a line does not link its own entry), its own line of categories too', async () => {
    await inWorkspace(async () => {
      const scene = await shopping();
      const target = await entry(scene.accountId, 'Relevé', -200);
      await prisma.treasuryLineEntryLink.create({ data: { lineId: scene.bread.id, entryId: target.id } });
      await transferLines({ lineIds: [scene.bread.id], targetId: target.id });
      const [bread] = await linesOf(target.id);
      expect(bread.linkedEntries).toEqual([]);
      const withCategories = await entry(scene.accountId, 'Carte', -300, { categoryIds: [scene.categoryId] });
      await prisma.treasuryLineEntryLink.create({ data: { lineId: scene.ice.id, entryId: withCategories.id } });
      await transferLines({ lineIds: [scene.ice.id], targetId: withCategories.id });
      const [own, ice] = await linesOf(withCategories.id);
      expect([own.links, own.linkedBy, own.linkedEntries, ice.links, ice.linkedBy, ice.linkedEntries]).toEqual([[], [], [], [], [], []]);
      expect(await prisma.treasuryLineEntryLink.count({ where: { entryId: withCategories.id } })).toBe(0);
    });
  });

  it('two lines linked to each other stay linked once; a line realizing an occurrence keeps it; a percentage of no cent keeps its share; all lines gone, the origin keeps its amount', async () => {
    await inWorkspace(async () => {
      const accountId = await account();
      const rent = await entry(accountId, 'Loyer', -900, { status: 'FORECAST', recurrence: ruleApart({ ...DEFAULT_RECURRENCE, frequency: 'MONTHLY' }).recurrence, date: '2026-11-05' });
      const origin = await entry(accountId, 'Virement', -1000.01, {
        lines: [
          { ...LINE, label: 'Loyer', value: -900 },
          { ...LINE, label: 'Remboursement', value: 50 },
          { ...LINE, label: 'Arrondi', mode: 'PERCENT', value: 0.0001 },
        ],
      });
      const [rentLine, refund, rounding] = await linesOf(origin.id);
      await prisma.treasuryEntryLine.update({ where: { id: rentLine.id }, data: { realizedForecastId: rent.id, realizedDate: new Date('2026-11-05T00:00:00Z') } });
      await prisma.treasuryLineLink.create({ data: { fromId: rentLine.id, toId: refund.id } });
      const target = await entry(accountId, 'Relevé', -2000);
      await transferLines({ lineIds: [rentLine.id, refund.id, rounding.id], targetId: target.id });
      const [movedRent, movedRefund, movedRounding] = await linesOf(target.id);
      expect([movedRent.realizedForecastId, formatOptionalDay(movedRent.realizedDate)]).toEqual([rent.id, '2026-11-05']);
      expect(await prisma.treasuryLineLink.count({ where: { OR: [{ fromId: { in: [movedRent.id, movedRefund.id] } }, { toId: { in: [movedRent.id, movedRefund.id] } }] } })).toBe(1);
      // 0.0001 % of 1 000,01 € rounds to no cent: kept as the same share of the target.
      expect({ mode: movedRounding.mode, value: fromDecimal(movedRounding.value) }).toEqual({ mode: 'PERCENT', value: 0.00005 });
      const left = await prisma.treasuryEntry.findUniqueOrThrow({ where: { id: origin.id }, include: { lines: true } });
      expect({ amount: fromDecimal(left.amount), lines: left.lines.length }).toEqual({ amount: -1000.01, lines: 0 });
    });
  });

  it('refuses, changing nothing: lines of several entries, the entry of the lines, an archived target, a forecast for lines of an actual entry, lines of a repeated forecast, a draft forecast', async () => {
    await inWorkspace(async () => {
      const scene = await shopping();
      const other = await entry(scene.accountId, 'Autre', -10, { lines: [{ ...LINE, label: 'Autre', value: -10 }] });
      const [otherLine] = await linesOf(other.id);
      await expect(transferLines({ lineIds: [scene.ice.id, otherLine.id], targetId: other.id })).rejects.toThrow(LINES_OF_ONE_ENTRY);
      await expect(transferLines({ lineIds: [scene.ice.id], targetId: scene.origin.id })).rejects.toThrow(SAME_ENTRY);
      const archived = await entry(scene.accountId, 'Archivé', -10);
      await setArchived('TREASURY_ENTRY', [archived.id], true);
      await expect(transferLines({ lineIds: [scene.ice.id], targetId: archived.id })).rejects.toThrow('Élément archivé');
      const forecast = await entry(scene.accountId, 'Prévu', -10, { status: 'FORECAST' });
      await expect(transferLines({ lineIds: [scene.ice.id], targetId: forecast.id })).rejects.toThrow('Les lignes d’un mouvement réel ne vont que dans un mouvement réel.');
      const repeated = await entry(scene.accountId, 'Loyer', -900, {
        status: 'FORECAST',
        recurrence: ruleApart({ ...DEFAULT_RECURRENCE, frequency: 'MONTHLY' }).recurrence,
        lines: [{ ...LINE, label: 'Charges', value: -100 }],
      });
      const [charges] = await linesOf(repeated.id);
      await expect(transferLinesToNewEntry({ lineIds: [charges.id], accountId: scene.accountId, date: '2026-11-03', label: 'Charges' })).rejects.toThrow(REPEATED_LINES_KEPT);
      // A draft forecast: neither gives its lines nor takes others.
      const draft = await createTreasuryEntry(
        { ...EMPTY_ENTRY, accountId: scene.accountId, status: 'FORECAST', date: '2026-11-20', label: 'Idées', amount: -10, categoryIds: [], methodId: null, lines: [{ ...LINE, label: 'Idée', value: -10 }] },
        true,
      );
      const [idea] = await linesOf(draft.id);
      await expect(transferLinesToNewEntry({ lineIds: [idea.id], accountId: scene.accountId, date: '2026-11-20', label: 'Idée' })).rejects.toThrow(DRAFT_MOVED_MESSAGE);
      const forecast2 = await entry(scene.accountId, 'Prévue', -50, { status: 'FORECAST', lines: [{ ...LINE, label: 'Lait', value: -5 }] });
      const [milk] = await linesOf(forecast2.id);
      await expect(transferLines({ lineIds: [milk.id], targetId: draft.id })).rejects.toThrow(DRAFT_MOVED_MESSAGE);
      await setArchived('TREASURY_ENTRY', [scene.origin.id], true);
      await expect(transferLines({ lineIds: [scene.ice.id], targetId: other.id })).rejects.toThrow('Élément archivé');
      expect(await linesOf(scene.origin.id)).toHaveLength(3);
      expect(await linesOf(other.id)).toHaveLength(1);
    });
  });
});

describe('dupliquer des lignes', () => {
  it('each copy right after its line, with what it carries but its links, realization and pointing; the entry keeps its amount', async () => {
    await inWorkspace(async () => {
      const { origin, ice, share, categoryId, relationId } = await shopping();
      await prisma.treasuryLineLink.create({ data: { fromId: ice.id, toId: share.id } });
      await setPointed({ lineIds: [ice.id], pointed: true });
      const duplicated = await duplicateLines({ lineIds: [share.id, ice.id] });
      expect(fromDecimal(duplicated.amount)).toBe(-100);
      const lines = await linesOf(origin.id);
      expect(lines.map((line) => [line.label, line.mode, fromDecimal(line.value), line.position])).toEqual([
        ['Glace', 'AMOUNT', -30, 0],
        ['Glace', 'AMOUNT', -30, 1],
        [null, 'PERCENT', 20, 2],
        [null, 'PERCENT', 20, 3],
        ['Pain', 'AMOUNT', -10, 4],
      ]);
      const copy = lines[1];
      expect([copy.relationId, copy.loan, copy.categories.map((category) => category.categoryId), formatOptionalDay(copy.date), copy.url, copy.pointed, copy.links.length, copy.linkedBy.length]).toEqual([
        relationId,
        true,
        [categoryId],
        '2026-10-30',
        'https://glace.example',
        false,
        0,
        0,
      ]);
      // The origin line keeps its pointing and link.
      expect([lines[0].pointed, lines[0].links.length]).toEqual([true, 1]);
    });
  });

  it('the split may go past the amount (never refused); refused on an archived entry or lines of several entries', async () => {
    await inWorkspace(async () => {
      const { origin, ice, accountId } = await shopping();
      await duplicateLines({ lineIds: [ice.id] });
      await duplicateLines({ lineIds: [ice.id] });
      expect((await linesOf(origin.id)).length).toBe(5);
      const other = await entry(accountId, 'Pharmacie', -20, { lines: [{ ...LINE, label: 'Crème', value: -5 }] });
      const [cream] = await linesOf(other.id);
      await expect(duplicateLines({ lineIds: [ice.id, cream.id] })).rejects.toThrow(LINES_OF_ONE_ENTRY);
      await setArchived('TREASURY_ENTRY', [other.id], true);
      await expect(duplicateLines({ lineIds: [cream.id] })).rejects.toThrow('Élément archivé');
    });
  });
});
