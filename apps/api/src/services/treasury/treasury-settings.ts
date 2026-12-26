import { deletingFilterValues } from '../workspaces/saved-filters';
import {
  treasuryCounterpartySchema,
  treasuryPaymentMethodSchema,
  type TreasuryCounterpartyInput,
  type TreasuryPaymentMethodInput,
} from '@ordo/shared';
import { nextPositionIn } from '../core/ordering';
import { usableCategoryIds } from '../categories/usable';
import { prisma } from '../../db';
import type { SettingsListRows } from '../core/settings-lists';
import type { TreasuryCounterparty, TreasuryPaymentMethod } from '../../generated/prisma/client';
import { clientError, fieldError, orNotFound, parseInput } from '../../graphql/errors';
import { invoiceCategories, setInvoiceCategorySets, type InvoiceCategories } from '../accounting/company';
import { findActive } from '../core/archive';
import { CATEGORY_ID } from '../core/relations';
import { deleteOrNotFound } from '../core/lookup';
import { checkedPatch } from '../core/patch';

/**
 * Deletes the budgets a category is the only category of (left without category, a budget goes; the others lose it
 * with the category, by the cascade of their links): run with the deletion of the category, in its transaction.
 * @param {string} id Category id.
 * @returns {Promise<void>}
 */
export async function deleteBudgetsOnlyIn(id: string): Promise<void> {
  const where = { categories: { some: { categoryId: id }, every: { categoryId: id } } };
  await deletingFilterValues(async () => (await prisma.treasuryBudget.findMany({ where, select: { id: true } })).map((budget) => budget.id), () => prisma.treasuryBudget.deleteMany({ where }));
}

/**
 * Number of budgets each category is the only category of (deleted with it), in the order of the categories.
 * @param {readonly string[]} ids Categories.
 * @returns {Promise<number[]>} Counts.
 */
export async function soleBudgetCounts(ids: readonly string[]): Promise<number[]> {
  const budgets = await prisma.treasuryBudget.findMany({ where: { categories: { some: { categoryId: { in: [...ids] } } } }, select: { categories: CATEGORY_ID } });
  const counts = new Map<string, number>();
  for (const budget of budgets) if (budget.categories.length === 1) counts.set(budget.categories[0].categoryId, (counts.get(budget.categories[0].categoryId) ?? 0) + 1);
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
 * A payment method a new movement takes from those it comes from (lines transferred, entries grouped) when it fits:
 * it exists, is not archived and serves the direction of the movement; else none.
 * @param {string | null | undefined} methodId Method. Optional.
 * @param {boolean} incoming Money in (else out).
 * @returns {Promise<string | null>} The method, or none.
 */
export async function fittingMethod(methodId: string | null | undefined, incoming: boolean): Promise<string | null> {
  if (!methodId) return null;
  const method = await prisma.treasuryPaymentMethod.findUnique({ where: { id: methodId }, select: { incoming: true, outgoing: true, archivedAt: true } });
  return method && !method.archivedAt && (incoming ? method.incoming : method.outgoing) ? methodId : null;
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
 * Deletes a payment method no card has (such a method is archived instead); its entries lose it.
 * @param {string} id Method id.
 * @returns {Promise<void>}
 */
export async function deletePaymentMethod(id: string): Promise<void> {
  if (await prisma.treasuryCard.count({ where: { methodId: id } })) throw clientError('BAD_USER_INPUT', 'Des cartes ont ce moyen de paiement : archivez-le plutôt.');
  await deletingFilterValues([id], () => deleteOrNotFound(prisma.treasuryPaymentMethod.deleteMany({ where: { id } }), 'Moyen de paiement'));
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
  await deletingFilterValues([id], () => deleteOrNotFound(prisma.treasuryCounterparty.deleteMany({ where: { id } }), 'Tiers'));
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
  const current = await invoiceCategories();
  const sets: Partial<InvoiceCategories> = {};
  for (const field of ['invoiceCategoryIds', 'creditNoteCategoryIds'] as const) {
    const ids = input[field];
    if (ids) sets[field] = await usableCategoryIds('TREASURY', ids, { keep: current[field], field, missingField: field });
  }
  await setInvoiceCategorySets(sets);
}

/** Writes of the payment methods as a settings list (their look and order). */
export const TREASURY_PAYMENT_METHOD_ROWS: SettingsListRows = {
  writeOne: (id, data) => prisma.treasuryPaymentMethod.update({ where: { id }, data }),
};

/** Writes of the counterparties as a settings list (their look and order). */
export const TREASURY_COUNTERPARTY_ROWS: SettingsListRows = {
  writeOne: (id, data) => prisma.treasuryCounterparty.update({ where: { id }, data }),
};
