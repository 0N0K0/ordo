import { addQuantities, type ListLinkInput, type ListSource, timesList, unfoldList } from '@ordo/shared';
import { prisma } from '../../db';
import type { Prisma, List, ListItem } from '../../generated/prisma/client';
import { notFound } from '../../graphql/errors';
import { BY_POSITION, BY_POSITION_ONLY } from '../core/ordering';
import { fromDecimal, toDecimal } from '../core/decimal';
import { peopleIds, withPeople, type WithPeople } from './people';

/** Item of a list once unfolded (the lists it contains opened), as it is summed into a list or taken from the stock. */
export interface ListPart {
  /** List added (the one chosen, whatever list the item is in): the source noted on the list. */
  listId: string;
  listLabel: string;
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

/** A list with its lines, in their order, each with its people. */
export type ListWithLines = List & { items: (ListItem & WithPeople)[] };

/** Client reading lists: the scoped one, or a transaction. */
type ListReader = Pick<typeof prisma, 'list'> | Prisma.TransactionClient;

/**
 * Some lists and every list they contain, at any depth, with their lines (a level read at a time, each list once).
 * @param {readonly string[]} ids Lists.
 * @param {ListReader} [client] Client or transaction. Optional. Default = the scoped client.
 * @returns {Promise<Map<string, ListWithLines>>} Lists by id (those not found left out).
 */
export async function listTree(ids: readonly string[], client: ListReader = prisma): Promise<Map<string, ListWithLines>> {
  const byId = new Map<string, ListWithLines>();
  for (let missing = [...new Set(ids)]; missing.length; ) {
    const lists = await client.list.findMany({ where: { id: { in: missing } }, include: { items: { orderBy: BY_POSITION, include: withPeople } } });
    for (const list of lists) byId.set(list.id, list);
    missing = [...new Set(lists.flatMap((list) => list.items.flatMap((item) => (item.childListId && !byId.has(item.childListId) ? [item.childListId] : []))))];
  }
  return byId;
}

/**
 * Items of lists times their multipliers, the lists they contain unfolded (their multipliers multiplied down the
 * tree), as they are summed into a list, in the order of the lists; each noted as coming from the list given.
 * @param {ListLinkInput[]} links Lists and multipliers.
 * @returns {Promise<ListPart[]>} Parts.
 */
export async function partsOf(links: ListLinkInput[]): Promise<ListPart[]> {
  const byId = await listTree(links.map((link) => link.listId));
  const lines = new Map([...byId].map(([id, list]) => [id, list.items.map((item) => ({ item, childListId: item.childListId, multiplier: fromDecimal(item.multiplier) }))]));
  return links.flatMap((link) => {
    const list = byId.get(link.listId);
    if (!list) throw notFound('Liste');
    return unfoldList((id) => lines.get(id), list.id, link.multiplier).map(({ line: { item }, multiplier }) => ({
      listId: list.id,
      listLabel: list.label,
      productId: item.productId,
      // An item of its own always has its label (`ListItem_one_target_check`).
      label: item.label ?? '',
      categoryId: item.categoryId,
      quantity: timesList(fromDecimal(item.quantity), multiplier),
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
 * Sources of an item once a part is added: its list's share grows (or appears, last).
 * @param {ListSource[]} sources Sources.
 * @param {ListPart} part Part.
 * @returns {ListSource[]} Sources.
 */
export function withSource(sources: ListSource[], part: ListPart): ListSource[] {
  const own = sources.find((source) => source.listId === part.listId);
  return own
    ? sources.map((source) => (source === own ? { ...source, quantity: addQuantities(source.quantity, part.quantity) } : source))
    : [...sources, { listId: part.listId, label: part.listLabel, quantity: part.quantity }];
}

/** A source as stored (`ShoppingItemSource`, `ChecklistItemSource`). */
export interface StoredSource {
  id: string;
  listId: string | null;
  label: string;
  /** Quantity it brings (checklists only). */
  quantity?: Prisma.Decimal | null;
  /** What the list asks for, before the stock (shopping lists only). */
  needed?: Prisma.Decimal | null;
}

/**
 * Sources of an item as the database keeps them, in the shape of the lists, each with the id of its row: on a
 * checklist, the quantity it brings (no need); on a shopping list, what its list asks for (no quantity: what an item
 * is to buy is read, `itemsToBuy`).
 * @param {readonly StoredSource[]} rows Rows, in their order.
 * @returns {(ListSource & { id: string, needed: number | null })[]} Sources.
 */
export const readSources = (rows: readonly StoredSource[]): (ListSource & { id: string; needed: number | null })[] =>
  rows.map((row) => ({ id: row.id, listId: row.listId, label: row.label, quantity: fromDecimal(row.quantity ?? null), needed: fromDecimal(row.needed ?? null) }));

/**
 * Rows of the sources of an item, in their order (nested `create` of a new item, or after its old ones are removed).
 * @param {readonly ListSource[]} sources Sources.
 * @returns {{ listId: string | null, label: string, quantity: Prisma.Decimal | null, position: number }[]} Rows.
 */
export const sourceRows = (sources: readonly ListSource[]) => sources.map((source, position) => ({ listId: source.listId, label: source.label, quantity: toDecimal(source.quantity), position }));

/**
 * Rows of the sources of an item copied (nested `create` of its copy): the same lists, labels and needs, in their order;
 * the copy then counts what its lists ask for against the stock on its own.
 * @param {readonly { listId: string | null, label: string, needed: Prisma.Decimal | null }[]} sources Sources of the original, in their order.
 * @returns {{ listId: string | null, label: string, needed: Prisma.Decimal | null, position: number }[]} Rows.
 */
export const copiedSourceRows = (sources: readonly { listId: string | null; label: string; needed: Prisma.Decimal | null }[]) =>
  sources.map((source, position) => ({ listId: source.listId, label: source.label, needed: source.needed, position }));

/** Order of the sources of an item: their position, then their id (never two read at the same place). */
export const SOURCES_ORDER: { orderBy: [{ position: 'asc' }, { id: 'asc' }] } = { orderBy: [BY_POSITION_ONLY, { id: 'asc' }] };

/** Message refusing to tick bought an item covered by the stock. */
export const COVERED_MESSAGE = 'Déjà en stock : rien à acheter.';

/** Message refusing to tick bought an item whose quantity typed by hand is 0. */
export const NOTHING_TO_BUY_MESSAGE = 'Quantité à 0 : rien à acheter.';

/**
 * Whether an item has 0 typed by hand: nothing to buy, never ticked bought (nor by the reception of its delivery).
 * @param {{ typedQuantity: Prisma.Decimal | null }} item Item.
 * @returns {boolean} Typed 0.
 */
export const typedZero = (item: { typedQuantity: Prisma.Decimal | null }): boolean => fromDecimal(item.typedQuantity) === 0;

