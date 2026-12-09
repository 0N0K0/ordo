import { catalogItemSchema, type CatalogItemInput } from '@ordo/shared';
import { prisma } from '../../db';
import { type CatalogItem } from '../../generated/prisma/client';
import { parseInput } from '../../graphql/errors';
import { requirePro } from '../workspaces/current-workspace';
import { findActive } from '../core/archive';
import { checkedPatch, givenColumns } from '../core/patch';
import { deleteOrNotFound } from '../core/lookup';
import { fromDecimal, toDecimal } from '../core/decimal';

/**
 * Prisma data of a catalogue item checked by its schema.
 * @param {ReturnType<typeof catalogItemSchema.parse>} data Item.
 * @returns {object} Prisma data.
 */
function itemData(data: ReturnType<typeof catalogItemSchema.parse>) {
  return {
    ...data,
    unitPrice: toDecimal(data.unitPrice),
    // A disbursement is re-invoiced without VAT.
    vatRate: toDecimal(data.kind === 'DISBURSEMENT' ? 0 : data.vatRate),
  };
}

/**
 * Adds an item or service to the catalogue.
 * @param {CatalogItemInput} input Item.
 * @returns {Promise<CatalogItem>} Item.
 */
export function createCatalogItem(input: CatalogItemInput): Promise<CatalogItem> {
  requirePro('catalogue');
  return prisma.catalogItem.create({ data: itemData(parseInput(catalogItemSchema, input)) });
}

/**
 * Changes some fields of a catalogue item (`undefined`: unchanged), checked as the whole item; not an archived one
 * (restore it first); only the columns of the fields given written (its rate with its kind: a disbursement has none).
 * The documents already written keep their lines.
 * @param {string} id Item id.
 * @param {Partial<CatalogItemInput>} changes Fields given.
 * @returns {Promise<CatalogItem>} Item.
 */
export async function updateCatalogItem(id: string, changes: Partial<CatalogItemInput>): Promise<CatalogItem> {
  const item = await findActive(prisma.catalogItem, id, 'Article');
  const stored = { kind: item.kind as CatalogItemInput['kind'], label: item.label, description: item.description, unit: item.unit, unitPrice: fromDecimal(item.unitPrice), vatRate: fromDecimal(item.vatRate) };
  const { values } = checkedPatch(catalogItemSchema, stored, changes);
  return prisma.catalogItem.update({ where: { id }, data: givenColumns(itemData(values), changes, [['kind', 'vatRate']]) });
}

/**
 * Deletes a catalogue item (lines are copies: documents are not changed).
 * @param {string} id Item id.
 * @returns {Promise<void>}
 */
export async function deleteCatalogItem(id: string): Promise<void> {
  await deleteOrNotFound(prisma.catalogItem.deleteMany({ where: { id } }), 'Article');
}
