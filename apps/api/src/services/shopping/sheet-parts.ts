import { addQuantities, type SheetLinkInput, type SheetSource, timesSheet, unfoldSheet } from '@ordo/shared';
import { prisma } from '../../db';
import type { Prisma, Sheet, SheetItem } from '../../generated/prisma/client';
import { notFound } from '../../graphql/errors';
import { BY_POSITION, BY_POSITION_ONLY } from '../core/ordering';
import { fromDecimal, toDecimal } from '../core/decimal';
import { peopleIds, withPeople, type WithPeople } from './people';
import { LOCKS, lockUntilCommit } from '../core/locks';

/** Item of a sheet once unfolded (the sheets it contains opened), as it is summed into a list or taken from the stock. */
export interface SheetPart {
  /** Sheet added (the one chosen, whatever sheet the item is in): the source noted on the list. */
  sheetId: string;
  sheetLabel: string;
  productId: string | null;
  label: string;
  categoryId: string | null;
  quantity: number | null;
  unitId: string | null;
  note: string | null;
  consumable: boolean;
  /** As the items of the shopping lists. */
  storeId: string | null;
  url: string | null;
  perishable: boolean;
  storageId: string | null;
  optional: boolean;
  memberIds: string[];
  relationIds: string[];
}

/** A sheet with its lines, in their order, each with its people. */
export type SheetWithLines = Sheet & { items: (SheetItem & WithPeople)[] };

/** Client reading sheets: the scoped one, or a transaction. */
type SheetReader = Pick<typeof prisma, 'sheet'> | Prisma.TransactionClient;

/**
 * Some sheets and every sheet they contain, at any depth, with their lines (a level read at a time, each sheet once).
 * @param {readonly string[]} ids Sheets.
 * @param {SheetReader} [client] Client or transaction. Optional. Default = the scoped client.
 * @returns {Promise<Map<string, SheetWithLines>>} Sheets by id (those not found left out).
 */
export async function sheetTree(ids: readonly string[], client: SheetReader = prisma): Promise<Map<string, SheetWithLines>> {
  const byId = new Map<string, SheetWithLines>();
  for (let missing = [...new Set(ids)]; missing.length; ) {
    const sheets = await client.sheet.findMany({ where: { id: { in: missing } }, include: { items: { orderBy: BY_POSITION, include: withPeople } } });
    for (const sheet of sheets) byId.set(sheet.id, sheet);
    missing = [...new Set(sheets.flatMap((sheet) => sheet.items.flatMap((item) => (item.childSheetId && !byId.has(item.childSheetId) ? [item.childSheetId] : []))))];
  }
  return byId;
}

/**
 * Items of sheets times their multipliers, the sheets they contain unfolded (their multipliers multiplied down the
 * tree), as they are summed into a list, in the order of the sheets; each noted as coming from the sheet given.
 * @param {SheetLinkInput[]} links Sheets and multipliers.
 * @returns {Promise<SheetPart[]>} Parts.
 */
export async function partsOf(links: SheetLinkInput[]): Promise<SheetPart[]> {
  const byId = await sheetTree(links.map((link) => link.sheetId));
  const lines = new Map([...byId].map(([id, sheet]) => [id, sheet.items.map((item) => ({ item, childSheetId: item.childSheetId, multiplier: fromDecimal(item.multiplier) }))]));
  return links.flatMap((link) => {
    const sheet = byId.get(link.sheetId);
    if (!sheet) throw notFound('Fiche');
    return unfoldSheet((id) => lines.get(id), sheet.id, link.multiplier).map(({ line: { item }, multiplier }) => ({
      sheetId: sheet.id,
      sheetLabel: sheet.label,
      productId: item.productId,
      // An item of its own always has its label (`SheetItem_one_target_check`).
      label: item.label ?? '',
      categoryId: item.categoryId,
      quantity: timesSheet(fromDecimal(item.quantity), multiplier),
      unitId: item.unitId,
      note: item.note,
      consumable: item.consumable,
      storeId: item.storeId,
      url: item.url,
      perishable: item.perishable,
      storageId: item.storageId,
      optional: item.optional,
      ...peopleIds(item),
    }));
  });
}

/**
 * Sources of an item once a part is added: its sheet's share grows (or appears, last).
 * @param {SheetSource[]} sources Sources.
 * @param {SheetPart} part Part.
 * @returns {SheetSource[]} Sources.
 */
export function withSource(sources: SheetSource[], part: SheetPart): SheetSource[] {
  const own = sources.find((source) => source.sheetId === part.sheetId);
  return own
    ? sources.map((source) => (source === own ? { ...source, quantity: addQuantities(source.quantity, part.quantity) } : source))
    : [...sources, { sheetId: part.sheetId, label: part.sheetLabel, quantity: part.quantity }];
}

/** A source as stored (`ShoppingItemSource`, `ChecklistItemSource`). */
export interface StoredSource {
  id: string;
  sheetId: string | null;
  label: string;
  /** Quantity it brings (checklists only). */
  quantity?: Prisma.Decimal | null;
  /** What the sheet asks for, before the stock (shopping lists only). */
  needed?: Prisma.Decimal | null;
}

/**
 * Sources of an item as the database keeps them, in the shape of the lists, each with the id of its row: on a
 * checklist, the quantity it brings (no need); on a shopping list, what its sheet asks for (no quantity: what an item
 * is to buy is read, `itemsToBuy`).
 * @param {readonly StoredSource[]} rows Rows, in their order.
 * @returns {(SheetSource & { id: string, needed: number | null })[]} Sources.
 */
export const readSources = (rows: readonly StoredSource[]): (SheetSource & { id: string; needed: number | null })[] =>
  rows.map((row) => ({ id: row.id, sheetId: row.sheetId, label: row.label, quantity: fromDecimal(row.quantity ?? null), needed: fromDecimal(row.needed ?? null) }));

/**
 * Rows of the sources of an item, in their order (nested `create` of a new item, or after its old ones are removed).
 * @param {readonly SheetSource[]} sources Sources.
 * @returns {{ sheetId: string | null, label: string, quantity: Prisma.Decimal | null, position: number }[]} Rows.
 */
export const sourceRows = (sources: readonly SheetSource[]) => sources.map((source, position) => ({ sheetId: source.sheetId, label: source.label, quantity: toDecimal(source.quantity), position }));

/** Order of the sources of an item: their position, then their id (never two read at the same place). */
export const SOURCES_ORDER: { orderBy: [{ position: 'asc' }, { id: 'asc' }] } = { orderBy: [BY_POSITION_ONLY, { id: 'asc' }] };

/** Message refusing to tick bought an item covered by the stock. */
export const COVERED_MESSAGE = 'Déjà en stock : rien à acheter.';

/**
 * Takes the lock of the items of a holder (`holderId`: a shopping list, or an order without list) until the end of the
 * current transaction (`LOCKS.shoppingListItems`): the sheets added or taken out (which count the items again), the
 * writes of its items, of its orders' items and deliveries wait for each other.
 * @param {Pick<Prisma.TransactionClient, '$executeRaw'>} client Client of the transaction.
 * @param {string} holderId Holder: a list, or an order without list.
 * @returns {Promise<void>}
 */
export const lockListItems = (client: Pick<Prisma.TransactionClient, '$executeRaw'>, holderId: string): Promise<void> => lockUntilCommit(client, LOCKS.shoppingListItems, holderId);
