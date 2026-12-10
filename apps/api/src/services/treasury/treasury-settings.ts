import {
  treasuryCategorySchema,
  treasuryCounterpartySchema,
  treasuryPaymentMethodSchema,
  type TreasuryCategoryInput,
  type TreasuryCounterpartyInput,
  type TreasuryPaymentMethodInput,
} from '@ordo/shared';
import { nextPositionIn } from '../core/ordering';
import { treeListService, type TreeListRows } from '../core/trees';
import { inTransaction, prisma } from '../../db';
import type { SettingsListRows } from '../core/settings-lists';
import type { Prisma, TreasuryCategory, TreasuryCounterparty, TreasuryPaymentMethod } from '../../generated/prisma/client';
import { fieldError, orNotFound, parseInput } from '../../graphql/errors';
import { getCompanyProfile, invoiceCategories } from '../accounting/company';
import { activeIds, findActive, refuseArchived } from '../core/archive';
import { connectIds, ID_ONLY } from '../core/relations';
import { deleteOrNotFound, findOrNotFound } from '../core/lookup';
import { checkedPatch } from '../core/patch';

/** Category of the treasury as validated. */
type ParsedCategory = ReturnType<typeof treasuryCategorySchema.parse>;

/** Writes of the categories of the treasury. */
export const TREASURY_CATEGORY_ROWS: TreeListRows<TreasuryCategory> = {
  insertOne: (data) => prisma.treasuryCategory.create({ data: data as Prisma.TreasuryCategoryUncheckedCreateInput }),
  writeOne: (id, data) => prisma.treasuryCategory.update({ where: { id }, data }),
  liftChildren: (id, parentId) => prisma.treasuryCategory.updateMany({ where: { parentId: id }, data: { parentId } }),
  removeOne: (id) => prisma.treasuryCategory.delete({ where: { id } }),
};

/**
 * Categories of the treasury, in one tree (for money in and out alike); a deleted one's sub-categories move up to its
 * parent, its entries and lines lose it.
 */
const categories = treeListService<TreasuryCategory, ParsedCategory, TreasuryCategoryInput>(
  'treasuryCategory',
  TREASURY_CATEGORY_ROWS,
  { notFound: 'Catégorie', missingParent: 'Catégorie parente' },
  {
    async parse(input, current) {
      const data = parseInput(treasuryCategorySchema, input);
      if (!data.parentId) return data;
      const parent = await findOrNotFound(prisma.treasuryCategory, data.parentId, 'Catégorie parente');
      // Nothing is put under an archived category (a category already there stays).
      if (parent.id !== current?.parentId) refuseArchived(parent, 'parentId');
      return data;
    },
    moveInput: (category, parentId) => ({ label: category.label, color: category.color, parentId }),
  },
);

/**
 * A category: created last among its siblings, updated (under another parent, it goes last), moved under another one
 * (or to the top level) at an index.
 */
export const { create: createCategory, update: updateCategory, move: moveCategory } = categories;

/**
 * Deletes a category, in one transaction: its sub-categories move up to its parent; it is taken off its entries, lines,
 * budgets and the invoicing settings (their other categories stay); a budget it was the only category of is deleted.
 * @param {string} id Category id.
 * @returns {Promise<void>}
 */
export async function deleteCategory(id: string): Promise<void> {
  await inTransaction(async () => {
    // Left without category, a budget goes; the others lose it with the category (cascade of their links).
    await prisma.treasuryBudget.deleteMany({ where: { categories: { some: { id }, every: { id } } } });
    await categories.remove(id);
  });
}

/**
 * Number of budgets each category is the only category of (deleted with it), in the order of the categories.
 * @param {readonly string[]} ids Categories.
 * @returns {Promise<number[]>} Counts.
 */
export async function soleBudgetCounts(ids: readonly string[]): Promise<number[]> {
  const budgets = await prisma.treasuryBudget.findMany({ where: { categories: { some: { id: { in: [...ids] } } } }, select: { categories: ID_ONLY } });
  const counts = new Map<string, number>();
  for (const budget of budgets) if (budget.categories.length === 1) counts.set(budget.categories[0].id, (counts.get(budget.categories[0].id) ?? 0) + 1);
  return ids.map((id) => counts.get(id) ?? 0);
}

/**
 * Creates a payment method.
 * @param {TreasuryPaymentMethodInput} input Method.
 * @returns {Promise<TreasuryPaymentMethod>} Method.
 */
export async function createPaymentMethod(input: TreasuryPaymentMethodInput): Promise<TreasuryPaymentMethod> {
  return prisma.treasuryPaymentMethod.create({ data: { ...parseInput(treasuryPaymentMethodSchema, input), position: await nextPositionIn('treasuryPaymentMethod') } });
}

/**
 * Checks that a payment method serves money in the direction of a movement (BAD_USER_INPUT under `methodId`).
 * Nothing is checked when no method is given.
 * @param {string | null | undefined} methodId Method. Optional.
 * @param {boolean} incoming Money in (else out).
 * @returns {Promise<void>}
 */
export async function assertMethodFor(methodId: string | null | undefined, incoming: boolean): Promise<void> {
  if (!methodId) return;
  const method = await orNotFound(prisma.treasuryPaymentMethod.findUnique({ where: { id: methodId }, select: { incoming: true, outgoing: true } }), 'Moyen de paiement');
  if (!(incoming ? method.incoming : method.outgoing)) {
    // eslint-disable-next-line no-restricted-syntax -- assertMethodFor itself.
    const message = incoming ? 'Ce moyen de paiement ne sert pas aux entrées.' : 'Ce moyen de paiement ne sert pas aux sorties.';
    throw fieldError('methodId', message);
  }
}

/**
 * Changes some fields of a payment method (`undefined`: unchanged), checked as the whole method; a direction used by
 * entries cannot be removed (asked when that direction is taken away); only the fields given written.
 * @param {string} id Method id.
 * @param {Partial<TreasuryPaymentMethodInput>} changes Fields given.
 * @returns {Promise<TreasuryPaymentMethod>} Method.
 */
export async function updatePaymentMethod(id: string, changes: Partial<TreasuryPaymentMethodInput>): Promise<TreasuryPaymentMethod> {
  const method = await findActive(prisma.treasuryPaymentMethod, id, 'Moyen de paiement');
  const { given } = checkedPatch(treasuryPaymentMethodSchema, { label: method.label, incoming: method.incoming, outgoing: method.outgoing }, changes);
  if (given.incoming === false && (await prisma.treasuryEntry.count({ where: { methodId: id, amount: { gt: 0 } } }))) {
    throw fieldError('incoming', 'Des entrées utilisent ce moyen de paiement.', 'Des entrées l’utilisent.');
  }
  if (given.outgoing === false && (await prisma.treasuryEntry.count({ where: { methodId: id, amount: { lt: 0 } } }))) {
    throw fieldError('outgoing', 'Des sorties utilisent ce moyen de paiement.', 'Des sorties l’utilisent.');
  }
  return prisma.treasuryPaymentMethod.update({ where: { id }, data: given });
}

/**
 * Deletes a payment method; its entries lose it.
 * @param {string} id Method id.
 * @returns {Promise<void>}
 */
export async function deletePaymentMethod(id: string): Promise<void> {
  await deleteOrNotFound(prisma.treasuryPaymentMethod.deleteMany({ where: { id } }), 'Moyen de paiement');
}

/**
 * Creates a counterparty.
 * @param {TreasuryCounterpartyInput} input Counterparty.
 * @returns {Promise<TreasuryCounterparty>} Counterparty.
 */
export async function createCounterparty(input: TreasuryCounterpartyInput): Promise<TreasuryCounterparty> {
  return prisma.treasuryCounterparty.create({ data: { ...parseInput(treasuryCounterpartySchema, input), position: await nextPositionIn('treasuryCounterparty') } });
}

/**
 * Changes some fields of a counterparty (`undefined`: unchanged; a null note: none), checked as the whole
 * counterparty; not an archived one (restore it first). Only the fields given written.
 * @param {string} id Counterparty id.
 * @param {Partial<TreasuryCounterpartyInput>} changes Fields given.
 * @returns {Promise<TreasuryCounterparty>} Counterparty.
 */
export async function updateCounterparty(id: string, changes: Partial<TreasuryCounterpartyInput>): Promise<TreasuryCounterparty> {
  const counterparty = await findActive(prisma.treasuryCounterparty, id, 'Tiers');
  const { given } = checkedPatch(treasuryCounterpartySchema, { name: counterparty.name, note: counterparty.note }, changes);
  return prisma.treasuryCounterparty.update({ where: { id }, data: given });
}

/**
 * Deletes a counterparty; its entries lose their payer or payee.
 * @param {string} id Counterparty id.
 * @returns {Promise<void>}
 */
export async function deleteCounterparty(id: string): Promise<void> {
  await deleteOrNotFound(prisma.treasuryCounterparty.deleteMany({ where: { id } }), 'Tiers');
}

/** Categories of the invoicing settings changed: those of the payments of invoices, of the refunds of credit notes. */
export interface InvoiceCategoriesChange {
  /** Undefined: unchanged. */
  invoiceCategoryIds?: string[];
  /** Undefined: unchanged. */
  creditNoteCategoryIds?: string[];
}

/**
 * Treasury categories of the payments of invoices (money in) and of the refunds of credit notes (money out), each a
 * set: the budgets their expected and actual movements count in (none: out of budget). Only the sets given are
 * checked and written; an archived category is not newly chosen (one already set stays).
 * @param {InvoiceCategoriesChange} input Sets given.
 * @returns {Promise<void>}
 */
export async function setInvoiceCategories(input: InvoiceCategoriesChange): Promise<void> {
  const company = await getCompanyProfile();
  const current = await invoiceCategories();
  const data: Record<string, { set: { id: string }[] }> = {};
  for (const [ids, field, relation] of [
    [input.invoiceCategoryIds, 'invoiceCategoryIds', 'invoiceCategories'],
    [input.creditNoteCategoryIds, 'creditNoteCategoryIds', 'creditNoteCategories'],
  ] as const) {
    if (!ids) continue;
    data[relation] = { set: connectIds(await activeIds(prisma.treasuryCategory, ids, 'Catégorie', { keep: current[field], field, missingField: field })) };
  }
  if (Object.keys(data).length) await prisma.companyProfile.update({ where: { id: company.id }, data });
}

/** Writes of the payment methods as a settings list (their look and order). */
export const TREASURY_PAYMENT_METHOD_ROWS: SettingsListRows = {
  writeOne: (id, data) => prisma.treasuryPaymentMethod.update({ where: { id }, data }),
};

/** Writes of the counterparties as a settings list (their look and order). */
export const TREASURY_COUNTERPARTY_ROWS: SettingsListRows = {
  writeOne: (id, data) => prisma.treasuryCounterparty.update({ where: { id }, data }),
};
