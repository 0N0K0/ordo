import { deletingFilterValues } from '../workspaces/saved-filters';
import {
  addQuantities,
  checklistItemSchema,
  clipText,
  freeLabel,
  itemNoteSchema,
  mapById,
  MARKDOWN_MAX,
  parseOptionalDay,
  LINK_LOOP_MESSAGE,
  productKey,
  QUANTITY_MAX,
  quantitySchema,
  type ListInput,
  type ListItemInput,
  listItemSchema,
  type ListChildInput,
  listChildSchema,
  type ListLinkInput,
  listLinkSchema,
  newListMultiplierSchema,
  LIST_MULTIPLIER_MIN,
  LIST_MULTIPLIER_MIN_MESSAGE,
  listSchema,
  type ListSource,
  listWouldLoop,
  type ItemTarget,
  shoppingItemSchema,
  DRAFT_LIST_MESSAGE,
  CONTAINED_LIST_DRAFT_MESSAGE,
} from '@ordo/shared';
import { z } from 'zod';
import { inTransaction, prisma } from '../../db';
import { currentWorkspaceId } from '../../workspace-context';
import { Prisma, type List, type ListItem, type Checklist, type ChecklistItem, type ShoppingItem, type ShoppingList } from '../../generated/prisma/client';
import { clientError, fieldError, isUniqueConflict, orNotFound, parseInput, rethrowUnique } from '../../graphql/errors';
import { assertLabelFree } from '../core/labels';
import { BY_POSITION, BY_POSITION_ONLY, nextPositionIn } from '../core/ordering';
import { copyOf, createShoppingList, editablePlace, type ItemPlace, shoppingListPlace, tasksClosed } from './shopping';
import { holderItems, lockPlace, OUT_OF_DELIVERY } from './holders';
import { assertPeople, peopleData, peopleIds, withPeople, type WithPeople } from './people';
import { releaseChecklistStock, syncChecklistStock } from './stock';
import { assertAllExist, assertExists, deleteOrNotFound, findOrNotFound } from '../core/lookup';
import { assertNoneArchived, assertNotArchived, assertActive, refuseArchived, activeIds, findActive } from '../core/archive';
import { NOT_DRAFT, refuseDrafts } from '../core/drafts';
import { assertActiveRefs, assertProductsActive, type ShoppingRefs } from './refs';
import { usableCategoryIds } from '../categories/usable';
import { linkedSavedCountdowns } from '../tasks/saved-countdowns';
import { deleteOrphanIcons, resolveIconUpdate, storeIcon } from '../core/icons';
import { CATEGORY_ID, categoryIdsOf, linkRows, relinkRows } from '../core/relations';
import { fromDecimal, toDecimal } from '../core/decimal';
import { itemsToBuy } from './list-stock';
import { partsOf, readSources, sourceRows, SOURCES_ORDER, withSource, type ListPart, type StoredSource } from './list-parts';
import { goneOccurrenceRowsWhere, type GoneComments } from '../core/comments';
import { occurrenceRowMove, occurrenceRowsWhere, ownedRow, OWNED_ROW_SELECT, type OccurrenceRowStore } from '../core/occurrence-rows';
import { checkedPatch, givenColumns, patchGives } from '../core/patch';
import { LOCKS, lockUntilCommit } from '../core/locks';

/** What a checklist belongs to: a routine or an event (one occurrence), or a task. */
export type ListOwner = { routineId: string; occurrenceDate: string } | { eventId: string; occurrenceDate: string } | { taskId: string };

/**
 * Checks the products and categories items refer to, and refuses the archived ones (and archived store, storage mode,
 * unit) newly given.
 * @param {ListItemInput[]} items Items.
 * @param {ShoppingRefs | null} [current] What the item changed has now (still valid when archived). Optional. Default = new items.
 * @returns {Promise<void>}
 */
async function assertProducts(items: ListItemInput[], current?: ShoppingRefs | null): Promise<void> {
  const ids = [...new Set(items.flatMap((item) => (item.productId ? [item.productId] : [])))];
  await assertAllExist(prisma.shoppingProduct, ids, 'Produit');
  const categories = [...new Set(items.flatMap((item) => (item.categoryId ? [item.categoryId] : [])))];
  await assertAllExist(prisma.category, categories, 'Catégorie');
  for (const item of items)
    await assertActiveRefs({ productId: item.productId, categoryId: item.categoryId, storeId: item.storeId, storageId: item.perishable ? item.storageId : null, unitId: item.unitId || null }, current);
}

/**
 * Checks what the fields given of an item of a list or of a checklist refer to, as `assertProducts` does for a whole
 * one: its product and category exist, and its product, category, store, storage mode and unit are not newly archived;
 * its people, when given. The fields left as stored are not read again (those it has stay valid).
 * @param {ListItemInput} values Item once patched.
 * @param {Partial<ListItemInput>} changes Fields given.
 * @param {ShoppingRefs} current What the item has now.
 * @returns {Promise<void>}
 */
async function assertGivenItemRefs(values: ListItemInput, changes: Partial<ListItemInput>, current: ShoppingRefs): Promise<void> {
  /**
   * Value of a field when the patch gives it (else null: nothing to check).
   * @param {keyof ListItemInput} field Field.
   * @param {string | null | undefined} value Value once patched.
   * @returns {string | null} Value to check.
   */
  const given = (field: keyof ListItemInput, value: string | null | undefined) => (patchGives(changes, [field]) ? (value ?? null) : null);
  const productId = given('productId', values.productId);
  const categoryId = given('categoryId', values.categoryId);
  await assertExists(prisma.shoppingProduct, productId, 'Produit');
  await assertExists(prisma.category, categoryId, 'Catégorie');
  const storageId = patchGives(changes, ['perishable', 'storageId']) && values.perishable ? (values.storageId ?? null) : null;
  await assertActiveRefs({ productId, categoryId, storeId: given('storeId', values.storeId), storageId, unitId: given('unitId', values.unitId || null) }, current);
  if (patchGives(changes, ['memberIds', 'relationIds'])) await assertPeople(values);
}

/**
 * Item of a list or of a checklist as stored, in the shape of its schema.
 * @param {ListItem | ChecklistItem} item Item.
 * @returns {ListItemInput} Item.
 */
const storedItem = (item: Pick<ChecklistItem, 'productId' | 'categoryId' | 'quantity' | 'unitId' | 'note' | 'consumable'> & { label: string | null }): ListItemInput => ({
  productId: item.productId,
  label: item.label ?? '',
  categoryId: item.categoryId,
  quantity: fromDecimal(item.quantity),
  unitId: item.unitId,
  note: item.note,
  consumable: item.consumable,
});

/**
 * Loads a list that can be changed: NOT_FOUND, or BAD_USER_INPUT when it is archived (read only).
 * @param {string} id List.
 * @returns {Promise<List>} List.
 */
function findOpenList(id: string): Promise<List> {
  return findActive(prisma.list, id, 'Liste');
}


/**
 * Refuses lists that are drafts (BAD_USER_INPUT `DRAFT_LIST_MESSAGE`): a draft is added nowhere.
 * @param {readonly string[]} ids Lists.
 * @param {string} [field] Field of the error. Optional. Default = a toast.
 * @returns {Promise<void>}
 */
const refuseDraftLists = (ids: readonly string[], field?: string): Promise<void> => refuseDrafts('LIST', ids, { message: DRAFT_LIST_MESSAGE, field });

/**
 * Refuses to make drafts of lists contained in another list (BAD_USER_INPUT `CONTAINED_LIST_DRAFT_MESSAGE`): a draft
 * is never used in another list, it is taken out of it first. Made active, nothing to check.
 * @param {readonly string[]} ids Lists whose state changes.
 * @param {boolean} draft Made drafts (else active).
 * @returns {Promise<void>}
 */
export async function assertListsDraftable(ids: readonly string[], draft: boolean): Promise<void> {
  if (draft && (await prisma.listItem.count({ where: { childListId: { in: [...ids] } } }))) throw clientError('BAD_USER_INPUT', CONTAINED_LIST_DRAFT_MESSAGE);
}

/**
 * Refuses the lists used to fill a list (BAD_USER_INPUT): archived (« Élément archivé… »), or drafts
 * (`DRAFT_LIST_MESSAGE`).
 * @param {string[]} ids Lists.
 * @returns {Promise<void>}
 */
async function assertListsUsable(ids: string[]): Promise<void> {
  await assertNoneArchived('LIST', ids);
  await refuseDraftLists(ids);
}

/**
 * Fields of an item of a list or of a checklist.
 * @param {ListItemInput} item Item.
 * @returns {object} Fields.
 */
const itemFields = (item: ListItemInput) => ({
  productId: item.productId,
  label: item.label,
  categoryId: item.categoryId,
  quantity: toDecimal(item.quantity),
  unitId: item.unitId || null,
  note: item.note?.trim() || null,
  consumable: item.consumable,
});
/**
 * Columns of an item of a list (people apart): those of a checklist item, and its store, link, conservation, optional.
 * @param {ListItemInput} item Item.
 * @returns {object} Columns.
 */
const listItemColumns = (item: ListItemInput) => ({
  ...itemFields(item),
  storeId: item.storeId ?? null,
  url: item.url ?? null,
  perishable: item.perishable ?? false,
  // A storage mode only for what is perishable.
  storageId: item.perishable ? (item.storageId ?? null) : null,
  optional: item.optional ?? false,
});

/**
 * Fields of an item of a list: those of a checklist item, and those of the shopping items (store, link, conservation,
 * whom it is for, optional).
 * @param {ListItemInput} item Item.
 * @param {'connect' | 'set'} mode People connected on creation, or replacing the previous ones.
 * @returns {object} Fields.
 */
const listItemFields = (item: ListItemInput, mode: 'connect' | 'set') => ({ ...listItemColumns(item), ...peopleData(item, mode) });

/**
 * Checks the categories of a list: one newly given is neither archived nor unusable for the lists.
 * @param {string[]} ids Categories.
 * @param {string[]} [current] Categories it has now (still valid when archived or no longer usable). Optional. Default = none.
 * @returns {Promise<string[]>} Categories, without duplicates.
 */
async function assertCategories(ids: string[], current: string[] = []): Promise<string[]> {
  return usableCategoryIds('LISTS', ids, { keep: current, field: 'categoryIds' });
}

/** Refusal of a list label already taken (lists are unique by label in the workspace, archived ones included). */
export const LIST_TAKEN = 'Une liste porte déjà ce libellé.';

/** Image of a list given with a change: a new file, or the current one removed. */
export interface ListIconChange {
  icon?: File | null;
  removeIcon?: boolean | null;
}

/**
 * Creates a list, last of the list (its items are added on its page), with its image when one is given, active or a
 * draft (checked the same).
 * @param {ListInput & ListIconChange} input List, and its image. Optional image.
 * @param {boolean} [draft] Created as a draft. Optional. Default = active.
 * @returns {Promise<List>} List.
 */
export async function createList({ icon, removeIcon: _removeIcon, ...input }: ListInput & ListIconChange, draft = false): Promise<List> {
  const data = await newListData(input);
  await assertLabelFree('list', data.label, { message: LIST_TAKEN });
  const iconId = icon ? await storeIcon(icon) : null;
  return prisma.list.create({ data: { ...data, draft, iconId, position: await nextPositionIn('list') } }).catch((error: unknown) => rethrowUnique(error, LIST_TAKEN));
}

/**
 * Columns of a new list, checked: its project and categories not archived, but those kept (already its own, a copy).
 * @param {ListInput} input List.
 * @param {{ projectId: string | null, categoryIds: string[] } | null} [kept] Project and categories kept even archived. Optional. Default = none.
 * @returns {Promise<object>} Columns, without position.
 */
async function newListData(input: ListInput, kept: { projectId: string | null; categoryIds: string[] } | null = null) {
  const data = parseInput(listSchema, input);
  await assertActive(prisma.project, data.projectId, 'Projet', { keep: kept?.projectId, field: 'projectId' });
  const categories = await assertCategories(data.categoryIds, kept?.categoryIds);
  return { label: data.label, color: data.color, note: data.note || null, portions: data.portions, projectId: data.projectId, categories: linkRows('categoryId', categories) };
}

/**
 * Changes some fields of a list (`undefined`: unchanged; a null color, note, portions or project: none): its name,
 * color, note, portions, project and categories, checked as the whole list; the project and the categories checked when given, and only the
 * fields given written; its image replaced or removed when given (the image left without use deleted).
 * @param {string} id List.
 * @param {Partial<ListInput> & ListIconChange} changes Fields given, and its image.
 * @returns {Promise<List>} List.
 */
export async function updateList(id: string, { icon, removeIcon, ...changes }: Partial<ListInput> & ListIconChange): Promise<List> {
  const list = await orNotFound(prisma.list.findUnique({ where: { id }, include: { categories: CATEGORY_ID } }), 'Liste');
  refuseArchived(list);
  const current = categoryIdsOf(list.categories);
  const { values } = checkedPatch(listSchema, { label: list.label, color: list.color, note: list.note, portions: list.portions, projectId: list.projectId, categoryIds: current }, changes);
  if (patchGives(changes, ['projectId'])) await assertActive(prisma.project, values.projectId, 'Projet', { keep: list.projectId, field: 'projectId' });
  const categories = patchGives(changes, ['categoryIds']) ? await assertCategories(values.categoryIds, current) : null;
  if (patchGives(changes, ['label']) && values.label !== list.label) await assertLabelFree('list', values.label, { message: LIST_TAKEN, exceptId: id });
  const iconId = await resolveIconUpdate(list.iconId, { icon, removeIcon });
  const updated = await prisma.list.update({
    where: { id },
    data: {
      ...givenColumns({ label: values.label, color: values.color, note: values.note || null, portions: values.portions, projectId: values.projectId }, changes),
      ...(iconId !== undefined && { iconId }),
      ...(categories && { categories: relinkRows('categoryId', categories) }),
    },
  }).catch((error: unknown) => rethrowUnique(error, LIST_TAKEN));
  if (iconId !== undefined) await deleteOrphanIcons([list.iconId]);
  return updated;
}

/**
 * Copies a list (its label, numbered when taken: the first free « (2) », « (3) »…; same color, image and portions) with its items (the lists it contains too) and saved timers,
 * last of the list, in one go; its project and categories are kept even archived.
 * @param {string} id List.
 * @returns {Promise<List>} Copy.
 */
export async function duplicateList(id: string): Promise<List> {
  const list = await orNotFound(prisma.list.findUnique({ where: { id }, include: { items: { orderBy: BY_POSITION, include: withPeople }, categories: CATEGORY_ID } }), 'Liste');
  refuseArchived(list);
  const categoryIds = categoryIdsOf(list.categories);
  // Its project and categories go with it, even archived (they are already its own).
  const data = await newListData({ label: list.label, color: list.color, note: list.note, portions: list.portions, projectId: list.projectId, categoryIds }, { projectId: list.projectId, categoryIds });
  // The list, its saved timers and its items at once: a copy is whole or not made.
  return prisma.$transaction(async (tx) => {
    // Its label unique among the lists: the first free « (2) », « (3) »…
    const taken = new Set((await tx.list.findMany({ select: { label: true } })).map((other) => other.label));
    // The same image (an image may be used by several rows).
    const copy = await tx.list.create({ data: { ...data, label: freeLabel(list.label, taken), iconId: list.iconId, position: await nextPositionIn('list', {}, tx), savedCountdowns: await linkedSavedCountdowns('LIST', id, tx) } });
    for (const item of list.items)
      await tx.listItem.create({
        data: {
          listId: copy.id,
          productId: item.productId,
          label: item.label,
          // A list it contains: the copy contains it too (no loop: nothing contains the copy).
          childListId: item.childListId,
          multiplier: item.multiplier,
          categoryId: item.categoryId,
          quantity: item.quantity,
          unitId: item.unitId,
          note: item.note,
          consumable: item.consumable,
          storeId: item.storeId,
          url: item.url,
          perishable: item.perishable,
          storageId: item.storageId,
          optional: item.optional,
          position: item.position,
          ...peopleData(peopleIds(item), 'connect'),
        },
      });
    return copy;
  }).catch((error: unknown) => rethrowUnique(error, LIST_TAKEN));
}

/**
 * Deletes a list (its links to routines, events and tasks with it, and the lines of the lists that contain it; its
 * image when nothing else uses it; the lists made of it stay, their sources keeping its label).
 * @param {string} id List.
 * @returns {Promise<void>}
 */
export async function deleteList(id: string): Promise<void> {
  const list = await prisma.list.findUnique({ where: { id }, select: { iconId: true } });
  await deletingFilterValues([id], () => deleteOrNotFound(prisma.list.deleteMany({ where: { id } }), 'Liste'));
  // Its image, when nothing else uses it.
  await deleteOrphanIcons([list?.iconId]);
}

/**
 * Adds an item to a list, last.
 * @param {string} listId List.
 * @param {ListItemInput} input Item.
 * @returns {Promise<ListItem>} Item.
 */
export async function addListItem(listId: string, input: ListItemInput): Promise<ListItem> {
  await findOpenList(listId);
  const data = parseInput(listItemSchema, input);
  await assertProducts([data]);
  await assertPeople(data);
  const position = await nextPositionIn('listItem', { listId });
  return prisma.listItem.create({ data: { ...listItemFields(data, 'connect'), listId, position } });
}

/**
 * Adds products to a list (their category and unit), last.
 * @param {string} listId List.
 * @param {string[]} productIds Products.
 * @returns {Promise<number>} Items added.
 */
export async function addListProducts(listId: string, productIds: string[]): Promise<string[]> {
  await findOpenList(listId);
  await assertProductsActive(productIds);
  const products = await prisma.shoppingProduct.findMany({ where: { id: { in: [...new Set(productIds)] } }, orderBy: { label: 'asc' }, include: withPeople });
  const position = await nextPositionIn('listItem', { listId });
  const start = position;
  // Each with its people (many-to-many: created one by one).
  const created = await prisma.$transaction(
    products.map((product, index) =>
      prisma.listItem.create({
        data: {
          listId,
          productId: product.id,
          label: product.label,
          categoryId: product.categoryId,
          quantity: null,
          unitId: product.unitId,
          consumable: product.consumable,
          storeId: product.storeId,
          url: product.url,
          perishable: product.perishable,
          storageId: product.storageId,
          position: start + index,
          ...peopleData(peopleIds(product), 'connect'),
        },
        select: { id: true },
      }),
    ),
  );
  return created.map((item) => item.id);
}

/** Refusal of a change of the fields of an item on a line that is a list (only its multiplier changes). */
export const LIST_LINE_MESSAGE = 'Cette ligne est une liste : seul son multiplicateur se change.';

/**
 * Changes some fields of an item of a list (`undefined`: unchanged), checked as the whole item; only what the fields
 * given refer to is checked again, and only those fields are written (its storage mode with whether it perishes).
 * @param {string} id Item.
 * @param {Partial<ListItemInput>} changes Fields given.
 * @returns {Promise<ListItem>} Item.
 */
export async function updateListItem(id: string, changes: Partial<ListItemInput>): Promise<ListItem> {
  const current = await orNotFound(prisma.listItem.findUnique({ where: { id }, include: withPeople }), 'Élément');
  await assertNotArchived('LIST', current.listId);
  if (current.childListId) throw clientError('BAD_USER_INPUT', LIST_LINE_MESSAGE);
  const stored = { ...storedItem(current), storeId: current.storeId, url: current.url, perishable: current.perishable, storageId: current.storageId, optional: current.optional, ...peopleIds(current) };
  const { values } = checkedPatch(listItemSchema, stored, changes);
  await assertGivenItemRefs(values, changes, current);
  return prisma.listItem.update({
    where: { id },
    data: { ...givenColumns(listItemColumns(values), changes, [['perishable', 'storageId']]), ...(patchGives(changes, ['memberIds', 'relationIds']) && peopleData(values, 'set')) },
  });
}

/**
 * Lists each list of the workspace contains (its lines that are lists).
 * @returns {Promise<Map<string, string[]>>} Lists contained, by list.
 */
async function childrenByList(): Promise<Map<string, string[]>> {
  const lines = await prisma.listItem.findMany({ where: { childListId: { not: null } }, select: { listId: true, childListId: true } });
  const children = new Map<string, string[]>();
  for (const line of lines) children.set(line.listId, [...(children.get(line.listId) ?? []), line.childListId!]);
  return children;
}

/**
 * Puts a list inside a list, times a multiplier, last (a live link: its items are unfolded wherever the list is
 * used). The list put inside exists, is not archived nor a draft (`DRAFT_LIST_MESSAGE`); a loop (the list itself, or a list that contains it, even
 * through others) is refused (« Ce lien créerait une boucle. », under `childListId`). The check and the line are
 * written in one transaction holding the lock of the workspace (`LOCKS.listChildren`).
 * @param {string} listId List.
 * @param {ListChildInput} input List put inside, and its multiplier.
 * @returns {Promise<ListItem>} Line.
 */
export async function addListChild(listId: string, input: ListChildInput): Promise<ListItem> {
  await findOpenList(listId);
  const data = parseInput(listChildSchema, input);
  await assertActive(prisma.list, data.childListId, 'Liste', { field: 'childListId' });
  // A draft is never used in another list.
  await refuseDraftLists([data.childListId], 'childListId');
  return inTransaction(async () => {
    // One at a time in a workspace: two lists put inside each other at once cannot close a loop.
    await lockUntilCommit(prisma, LOCKS.listChildren, currentWorkspaceId());
    const children = await childrenByList();
    if (listWouldLoop((id) => children.get(id) ?? [], listId, data.childListId)) throw fieldError('childListId', LINK_LOOP_MESSAGE);
    const position = await nextPositionIn('listItem', { listId });
    return prisma.listItem.create({ data: { listId, label: null, childListId: data.childListId, multiplier: toDecimal(data.multiplier), position } });
  });
}

/** Refusal of a multiplier given to a line of a list that is an item of its own (not a list). */
export const NOT_A_LIST_LINE_MESSAGE = 'Cette ligne n’est pas une liste : elle n’a pas de multiplicateur.';

/**
 * Changes how many times a line of a list takes the list it contains (0,25 to 999); refused in an archived list and
 * on a line that is not a list.
 * @param {string} id Line.
 * @param {number} multiplier Times.
 * @returns {Promise<ListItem>} Line.
 */
export async function setListChildMultiplier(id: string, multiplier: number): Promise<ListItem> {
  const line = await findOrNotFound(prisma.listItem, id, 'Élément');
  await assertNotArchived('LIST', line.listId);
  if (!line.childListId) throw clientError('BAD_USER_INPUT', NOT_A_LIST_LINE_MESSAGE);
  const times = parseInput(newListMultiplierSchema, multiplier);
  return prisma.listItem.update({ where: { id }, data: { multiplier: toDecimal(times) } });
}

/**
 * Removes items of a list (their comments with them).
 * @param {string[]} ids Items.
 * @returns {Promise<void>}
 */
export async function deleteListItems(ids: string[]): Promise<void> {
  const items = await prisma.listItem.findMany({ where: { id: { in: ids } }, select: { listId: true } });
  await assertNoneArchived('LIST', [...new Set(items.map((item) => item.listId))]);
  await prisma.listItem.deleteMany({ where: { id: { in: ids } } });
}

/**
 * Part as a shopping item takes it: its label and note cut to the text sizes (texts saved before
 * them may be longer), its quantity capped, then checked by the shopping item schemas.
 * @param {ListPart} part Part.
 * @returns {ListPart} Part that fits a shopping item.
 */
function fitForShopping(part: ListPart): ListPart {
  /**
   * Text cut to a length (clipText), none kept as none.
   * @param {string | null} text Text.
   * @param {number} [max] Most characters. Optional. Default = `TEXT_MAX`.
   * @returns {string | null} Cut text.
   */
  const cut = (text: string | null, max?: number): string | null => (text === null ? null : clipText(text, max));
  return {
    ...part,
    label: parseInput(shoppingItemSchema.shape.label, cut(part.label)),
    note: parseInput(itemNoteSchema, cut(part.note, MARKDOWN_MAX)),
    quantity: part.quantity === null ? null : parseInput(quantitySchema, Math.min(part.quantity, QUANTITY_MAX)),
  };
}

/**
 * A part of a list added to a row that has the same product (or the same label and unit): its quantity added, the list
 * noted with its share. The one sum of the lists made of lists (checklists, shopping lists).
 * @param {{ quantity: number | null, sources: ListSource[] }} row Row.
 * @param {ListPart} part Part.
 * @returns {{ quantity: number | null, sources: ListSource[] }} Quantity and sources of the row.
 */
const summedPart = (row: { quantity: number | null; sources: ListSource[] }, part: ListPart): { quantity: number | null; sources: ListSource[] } => ({
  quantity: addQuantities(row.quantity, part.quantity),
  sources: withSource(row.sources, part),
});

/**
 * `summedPart` of a stored row (its quantity and its sources as the database keeps them).
 * @param {Prisma.Decimal | null} quantity Quantity stored.
 * @param {readonly StoredSource[]} sources Sources stored, in their order.
 * @param {ListPart} part Part.
 * @returns {{ quantity: number | null, sources: ListSource[] }} Quantity and sources of the row.
 */
const storedSum = (quantity: Prisma.Decimal | null, sources: readonly StoredSource[], part: ListPart) => summedPart({ quantity: fromDecimal(quantity), sources: readSources(sources) }, part);

/**
 * Sources of an item written again (its rows replaced, in their order), in a nested update.
 * @param {readonly ListSource[]} sources Sources.
 * @returns {object} Relation update.
 */
const sourcesSet = (sources: readonly ListSource[]) => ({ deleteMany: {}, create: sourceRows(sources) });

/** Include of the sources of an item, in their order. */
const WITH_SOURCES = { sources: SOURCES_ORDER } as const;

// Shopping lists ----------------------------------------------------------------------------------------------------

/** What adding lists to a shopping list did: their shares that add something (or have no quantity), and those the stock covers. */
export interface ListsAdded {
  added: number;
  covered: number;
}

/** A share of a list in an item while lists are added: what it asks for, and whether it is to write. */
interface NeedShare {
  /** Its row, once written. */
  id?: string;
  listId: string | null;
  label: string;
  needed: number | null;
  /** Its place among the sources of its item. */
  position: number;
  changed: boolean;
}

/**
 * Adds parts of lists to a shopping list or an order: each part is summed with the item of its holder (the list, or
 * the order without list) not bought yet of the same product (or same label and unit), its need added to the share of
 * the list added (`needed`, a row per item and list, kept with its id), else a new item is added in the place,
 * wanting nothing by hand (a product with its fields). Added to an order of a list, a part goes on the list and into
 * the order, as the products added to it: the item it is summed with is one of the order first, else one in no order
 * (put in the order: never one paid with its list, a part is summed with items not bought yet only), else a new item
 * is made in the order; an item of another order is never touched (the same product ordered from two stores). What
 * the items are to buy is read from it (`itemsToBuy`), never stored. Under the lock of the holder (`LOCKS.shoppingListItems`, the items read
 * after it): two lists added at once are summed one after the other.
 * @param {ItemPlace} place List, order and holder of the items added (`editablePlace`, `shoppingListPlace`).
 * @param {ListPart[]} parts Parts, fitted for shopping, in their order.
 * @param {readonly string[]} listIds Lists added (those counted in the answer).
 * @returns {Promise<ListsAdded>} Shares of these lists that add something (or have no quantity), and those the stock covers.
 */
async function addPartsToList(place: ItemPlace, parts: ListPart[], listIds: readonly string[]): Promise<ListsAdded> {
  const products = await prisma.shoppingProduct.findMany({ where: { id: { in: parts.flatMap((part) => (part.productId ? [part.productId] : [])) } }, include: withPeople });
  const productById = mapById(products);
  return inTransaction(async () => {
    // One at a time on a holder: two lists added at once read the items the other wrote.
    await lockPlace(place);
    const items = await prisma.shoppingItem.findMany({
      where: { ...holderItems(place.holderId), purchasedAt: null },
      select: { id: true, productId: true, label: true, unitId: true, optional: true, orderId: true, sources: { select: { id: true, listId: true, label: true, needed: true, position: true }, ...SOURCES_ORDER } },
      orderBy: BY_POSITION_ONLY,
    });
    const rows = items.map((item) => ({ ...item, wasOptional: item.optional, shares: item.sources.map((source): NeedShare => ({ ...source, needed: fromDecimal(source.needed), changed: false })) }));
    /**
     * How fit an item is to take a part: of the order the parts are added to, else in no order (put in it); one of
     * another order never takes it (-1: a new item is made in the order); all alike on a list.
     * @param {{ orderId: string | null }} row Item.
     * @returns {number} Rank (the highest taken; the last of the same rank).
     */
    const rank = (row: { orderId: string | null }): number => (place.orderId === null ? 0 : row.orderId === place.orderId ? 2 : row.orderId === null ? 1 : -1);
    const byKey = new Map<string, (typeof rows)[number]>();
    for (const row of rows) {
      const best = byKey.get(productKey(row));
      if (rank(row) >= 0 && (!best || rank(row) >= rank(best))) byKey.set(productKey(row), row);
    }
    const touched = new Set<(typeof rows)[number]>();
    // Items of the list in no order a part goes to: put in the order.
    const moved = new Set<string>();
    let position = await nextPositionIn('shoppingItem', holderItems(place.holderId));
    for (const part of parts) {
      const key = productKey(part);
      let row = byKey.get(key);
      if (!row) {
        const product = part.productId ? productById.get(part.productId) : undefined;
        const created = product
          ? await prisma.shoppingItem.create({
              data: {
                ...copyOf(product, product.id, position),
                ...place,
                categoryId: part.categoryId ?? product.categoryId,
                note: part.note ?? product.note,
                // Asked for by its list only: no quantity typed by hand.
                typedQuantity: null,
                unitId: part.unitId ?? product.unitId,
                // The fields of the list item, those of the product without them.
                storeId: part.storeId ?? product.storeId,
                url: part.url ?? product.url,
                perishable: part.perishable || product.perishable,
                storageId: part.storageId ?? product.storageId,
                optional: part.optional,
                ...(part.memberIds.length || part.relationIds.length ? peopleData(part, 'connect') : {}),
              },
            })
          : await prisma.shoppingItem.create({
              data: {
                ...place,
                label: part.label,
                categoryId: part.categoryId,
                note: part.note,
                unitId: part.unitId,
                storeId: part.storeId,
                url: part.url,
                perishable: part.perishable,
                storageId: part.storageId,
                optional: part.optional,
                ...peopleData(part, 'connect'),
                position,
              },
            });
        position += 1;
        row = { id: created.id, productId: created.productId, label: created.label, unitId: created.unitId, optional: created.optional, orderId: created.orderId, wasOptional: created.optional, sources: [], shares: [] };
        rows.push(row);
        byKey.set(key, row);
      } else {
        // Optional only while every list it comes from says so.
        row.optional = row.optional && part.optional;
        if (place.orderId && row.orderId === null) {
          row.orderId = place.orderId;
          moved.add(row.id);
        }
      }
      const own = row.shares.find((share) => share.listId === part.listId);
      if (own) Object.assign(own, { needed: addQuantities(own.needed, part.quantity), changed: true });
      // A new source after the others (never at the place of one).
      else row.shares.push({ listId: part.listId, label: part.listLabel, needed: part.quantity, position: Math.max(-1, ...row.shares.map((share) => share.position)) + 1, changed: true });
      touched.add(row);
    }
    if (moved.size) await prisma.shoppingItem.updateMany({ where: { id: { in: [...moved] } }, data: { orderId: place.orderId } });
    for (const row of touched) {
      if (row.optional !== row.wasOptional) await prisma.shoppingItem.update({ where: { id: row.id }, data: { optional: row.optional } });
      for (const share of row.shares) {
        if (!share.changed) continue;
        if (share.id) await prisma.shoppingItemSource.update({ where: { id: share.id }, data: { needed: toDecimal(share.needed) } });
        else share.id = (await prisma.shoppingItemSource.create({ data: { itemId: row.id, listId: share.listId, label: share.label, needed: toDecimal(share.needed), position: share.position } })).id;
      }
    }
    const toBuy = await itemsToBuy([place.holderId]);
    const result: ListsAdded = { added: 0, covered: 0 };
    for (const row of touched)
      for (const share of row.shares) {
        if (!share.listId || !listIds.includes(share.listId)) continue;
        if (share.needed && share.id && toBuy.get(row.id)?.shares.get(share.id) === 0) result.covered += 1;
        else result.added += 1;
      }
    return result;
  });
}

/**
 * Adds a list (times a multiplier) to a shopping list or an order (`addPartsToList`; an order of a list: on its list
 * and into the order): its items, the lists it contains unfolded, summed with those of its holder not bought yet; a
 * product followed in stock brings only what the stock lacks.
 * @param {ItemTarget} target Shopping list or order.
 * @param {string} listId List.
 * @param {number} multiplier Times.
 * @returns {Promise<ListsAdded>} Parts added, and those covered by the stock.
 */
export async function addListToShoppingList(target: ItemTarget, listId: string, multiplier: number): Promise<ListsAdded> {
  const place = await editablePlace(target);
  await assertListsUsable([listId]);
  const times = parseInput(newListMultiplierSchema, multiplier);
  return addPartsToList(place, (await partsOf([{ listId, multiplier: times }])).map(fitForShopping), [listId]);
}

/** Most lists a new shopping list is made of. */
const NEW_SHOPPING_LIST_LISTS_MAX = 50;

/** Message refusing lists on a new list whose tasks are all closed (it would be closed with them). */
export const CLOSED_TASKS_LISTS_MESSAGE = 'Les tâches choisies sont toutes fermées : la liste d’achats serait clôturée, les listes ne peuvent pas y être ajoutées.';

/**
 * Creates a shopping list (`createShoppingList`): empty, with the missing products, and / or with lists, each
 * once, added together as `addListToShoppingList` adds one (summed by product, or by label and unit; a product
 * followed in stock brings only what the stock lacks, the lists sharing its stock), in the order given; all of it in
 * one transaction (all written or none). The lists are checked before anything is written: 50 at most, each existing,
 * neither archived nor a draft (`DRAFT_LIST_MESSAGE`); refused when the tasks chosen are all closed (the list would be closed with them).
 * @param {{ label: string, taskIds: string[], missing: boolean, listIds: string[], projectId?: string | null, draft?: boolean }} input List, whether it takes the missing products, lists, its own project, whether it is a draft (default = active).
 * @returns {Promise<{ shoppingList: ShoppingList } & ListsAdded>} Shopping list, and the parts of its lists added and covered by the stock.
 */
export async function createShoppingListFrom({
  listIds,
  ...input
}: {
  label: string;
  taskIds: string[];
  missing: boolean;
  listIds: string[];
  projectId?: string | null;
  draft?: boolean;
}): Promise<{ shoppingList: ShoppingList } & ListsAdded> {
  if (new Set(listIds).size > NEW_SHOPPING_LIST_LISTS_MAX) throw fieldError('listIds', `${NEW_SHOPPING_LIST_LISTS_MAX} listes au plus.`);
  const lists = await activeIds(prisma.list, listIds, 'Liste', { field: 'listIds' });
  await refuseDraftLists(lists, 'listIds');
  if (lists.length && tasksClosed(await prisma.task.findMany({ where: { id: { in: input.taskIds } }, select: { closedAt: true } }))) throw fieldError('taskIds', CLOSED_TASKS_LISTS_MESSAGE);
  return inTransaction(async () => {
    const shoppingList = await createShoppingList(input);
    if (!lists.length) return { shoppingList, added: 0, covered: 0 };
    const parts = (await partsOf(lists.map((listId) => ({ listId, multiplier: 1 })))).map(fitForShopping);
    return { shoppingList, ...(await addPartsToList(shoppingListPlace(shoppingList.id), parts, lists)) };
  });
}

/**
 * Takes a list out of a shopping list or an order: its share leaves their items (its row removed), those of the list
 * (in an order or not), or those of the order only; an item bought keeps what was bought (its share removed); an item
 * not bought yet it alone brought (no quantity typed by hand) is removed (an item with comments stays, without quantity).
 * Taken out of an order of a list, its share goes back to the list from each item of the order not bought yet
 * (`partBackToList`): the need stays on the list, out of the order. What the others are to buy is read from what is
 * left (`itemsToBuy`). Under the lock of the holder (`LOCKS.shoppingListItems`), as the lists added.
 * @param {ItemTarget} target Shopping list or order.
 * @param {string} listId List.
 * @returns {Promise<void>}
 */
export async function removeListFromShoppingList(target: ItemTarget, listId: string): Promise<void> {
  const place = await editablePlace(target);
  await inTransaction(async () => {
    await lockPlace(place);
    const items = await prisma.shoppingItem.findMany({
      where: { ...(place.orderId ? { orderId: place.orderId } : holderItems(place.holderId)), sources: { some: { listId } } },
      include: { ...withPeople, sources: { select: { id: true, listId: true, needed: true, position: true } }, _count: { select: { comments: true } } },
      orderBy: BY_POSITION_ONLY,
    });
    // Out of an order of a list: the items of the list not bought yet in no order, which take back what leaves it.
    const back = place.orderId && place.shoppingListId ? { shoppingListId: place.shoppingListId, free: await freeItemsOf(place.shoppingListId), position: await nextPositionIn('shoppingItem', holderItems(place.shoppingListId)) } : null;
    for (const item of items) {
      const rest = item.sources.filter((source) => source.listId !== listId);
      const alone = !item.purchasedAt && !rest.length && !fromDecimal(item.typedQuantity);
      if (back && !item.purchasedAt) await partBackToList(item, listId, alone, back);
      // An item with comments stays (without quantity).
      else if (alone && !item._count.comments) await prisma.shoppingItem.delete({ where: { id: item.id } });
      else await prisma.shoppingItemSource.deleteMany({ where: { itemId: item.id, listId } });
    }
  });
}

/** A source of an item as `partBackToList` moves it: its row, its list, what it asks for, its place. */
interface MovedSource {
  id: string;
  listId: string | null;
  needed: Prisma.Decimal | null;
  position: number;
}

/** An item of a list not bought yet in no order, with its sources (`freeItemsOf`), kept up to date as parts join it. */
interface FreeItem {
  id: string;
  sources: MovedSource[];
}

/** Where the parts taken out of an order go back on its list: its items not bought yet in no order, the next place. */
interface BackToList {
  shoppingListId: string;
  free: Map<string, FreeItem>;
  position: number;
}

/**
 * Items of a list not bought yet in no order, by product (or label and unit, `productKey`): the last of each, as a list
 * added sums its part with the last of them. In the transaction of the caller, under the lock of the list.
 * @param {string} shoppingListId Shopping list.
 * @returns {Promise<Map<string, FreeItem>>} Items by key.
 */
async function freeItemsOf(shoppingListId: string): Promise<Map<string, FreeItem>> {
  const rows = await prisma.shoppingItem.findMany({
    where: { shoppingListId, orderId: null, purchasedAt: null },
    select: { id: true, productId: true, label: true, unitId: true, sources: { select: { id: true, listId: true, needed: true, position: true } } },
    orderBy: BY_POSITION_ONLY,
  });
  return new Map(rows.map((row) => [productKey(row), { id: row.id, sources: row.sources }]));
}

/**
 * The share of a list taken out of an order of a list, from an item of the order not bought yet: it goes back to the
 * list, in no order, whether the item wants something else or not. It joins the item of its product (or label and
 * unit) not bought yet in no order on the list (added to the share of the same list, or a source after the others),
 * else a new item in no order (the fields of the item, no quantity typed by hand); an item it alone brought, without
 * comments and without such an item, simply leaves the order (and its delivery). The item of the order keeps its other
 * wants; with nothing left, it is deleted, unless it has comments (it stays in the order, with nothing). The items in
 * no order kept up to date for the next parts. In the transaction of the caller, under the lock of the list.
 * @param {ShoppingItem & WithPeople & { sources: MovedSource[], _count: { comments: number } }} item Item of the order.
 * @param {string} listId List taken out.
 * @param {boolean} alone The list alone brought it (nothing else wanted).
 * @param {BackToList} back Items of the list in no order, the next place there.
 * @returns {Promise<void>}
 */
async function partBackToList(item: ShoppingItem & WithPeople & { sources: MovedSource[]; _count: { comments: number } }, listId: string, alone: boolean, back: BackToList): Promise<void> {
  const key = productKey(item);
  const into = back.free.get(key);
  const share = item.sources.find((source) => source.listId === listId);
  if (!share) return;
  if (!into && alone && !item._count.comments) {
    await prisma.shoppingItem.update({ where: { id: item.id }, data: { orderId: null, ...OUT_OF_DELIVERY } });
    back.free.set(key, { id: item.id, sources: item.sources });
    return;
  }
  if (into) {
    const own = into.sources.find((source) => source.listId === listId);
    if (own) {
      own.needed = toDecimal(addQuantities(fromDecimal(own.needed), fromDecimal(share.needed)));
      await prisma.shoppingItemSource.update({ where: { id: own.id }, data: { needed: own.needed } });
      await prisma.shoppingItemSource.delete({ where: { id: share.id } });
    } else {
      const position = Math.max(-1, ...into.sources.map((source) => source.position)) + 1;
      await prisma.shoppingItemSource.update({ where: { id: share.id }, data: { itemId: into.id, position } });
      into.sources.push({ ...share, position });
    }
  } else {
    const created = await prisma.shoppingItem.create({ data: { ...copyOf(item, item.productId, back.position, null), ...shoppingListPlace(back.shoppingListId), optional: item.optional } });
    back.position += 1;
    await prisma.shoppingItemSource.update({ where: { id: share.id }, data: { itemId: created.id } });
    back.free.set(key, { id: created.id, sources: [share] });
  }
  if (alone && !item._count.comments) await prisma.shoppingItem.delete({ where: { id: item.id } });
}

// Lists of routines, events and tasks ---------------------------------------------------------------------------------

/** Ids of what may own lists (one of them is set). */
type OwnerIds = { routineId?: string | null; eventId?: string | null; taskId?: string | null };

/** Where clause of what owns lists: a routine, an event or a task. */
export type OwnerScope = { routineId: string } | { eventId: string } | { taskId: string };

/**
 * Where clause of what owns lists: a routine, an event or a task, exactly one.
 * @param {OwnerIds} owner Owner (one of them; an occurrence date is left out).
 * @returns {OwnerScope} Where clause.
 */
export function ownerScope(owner: OwnerIds): OwnerScope {
  const set: OwnerScope[] = [];
  if (owner.routineId) set.push({ routineId: owner.routineId });
  if (owner.eventId) set.push({ eventId: owner.eventId });
  if (owner.taskId) set.push({ taskId: owner.taskId });
  if (set.length !== 1) throw clientError('BAD_USER_INPUT', 'Une routine, un évènement ou une tâche, un seul.');
  return set[0];
}

/**
 * Checks that what owns lists exists.
 * @param {OwnerScope} scope Owner.
 * @returns {Promise<void>}
 */
async function assertOwner(scope: OwnerScope): Promise<void> {
  if ('routineId' in scope) await assertExists(prisma.routine, scope.routineId, 'Routine');
  else if ('eventId' in scope) await assertExists(prisma.calendarEvent, scope.eventId, 'Évènement');
  else await assertExists(prisma.task, scope.taskId, 'Tâche');
}

/**
 * Checks that what owns lists exists and is not archived (its lists and checklists are read only with it).
 * @param {OwnerScope} scope Owner.
 * @returns {Promise<void>}
 */
async function assertOwnerActive(scope: OwnerScope): Promise<void> {
  if ('routineId' in scope) await assertActive(prisma.routine, scope.routineId, 'Routine');
  else if ('eventId' in scope) await assertActive(prisma.calendarEvent, scope.eventId, 'Évènement');
  else await assertActive(prisma.task, scope.taskId, 'Tâche');
}

/**
 * Refuses a change of checklists whose owner (routine, event, task) is archived (BAD_USER_INPUT « Élément archivé… »).
 * @param {Prisma.ChecklistWhereInput} where Checklists changed.
 * @returns {Promise<void>}
 */
async function assertChecklistsOpen(where: Prisma.ChecklistWhereInput): Promise<void> {
  const lists = await prisma.checklist.findMany({ where, select: { routineId: true, eventId: true, taskId: true } });
  await assertNoneArchived(
    'routine',
    lists.map((list) => list.routineId),
  );
  await assertNoneArchived(
    'calendarEvent',
    lists.map((list) => list.eventId),
  );
  await assertNoneArchived(
    'task',
    lists.map((list) => list.taskId),
  );
}

/**
 * Items of the lists of an owner times their multipliers, the archived lists and the drafts left out.
 * @param {OwnerScope} scope Owner.
 * @returns {Promise<ListPart[] | null>} Parts, or null when it has no lists.
 */
async function listPartsOf(scope: OwnerScope): Promise<ListPart[] | null> {
  const links = await prisma.listLink.findMany({ where: { ...scope, list: { archivedAt: null, ...NOT_DRAFT } }, orderBy: BY_POSITION_ONLY });
  return links.length ? partsOf(links.map((link) => ({ listId: link.listId, multiplier: fromDecimal(link.multiplier) }))) : null;
}

/**
 * Sets the lists of a routine, an event or a task (its checklists made later follow them; those made stay). A
 * multiplier new or changed is 0,25 at least; one stored smaller stays valid while its list keeps it unchanged.
 * @param {OwnerIds} owner Owner.
 * @param {ListLinkInput[]} links Lists and multipliers, in order.
 * @returns {Promise<void>}
 */
export async function setListLinks(owner: OwnerIds, links: ListLinkInput[]): Promise<void> {
  const where = ownerScope(owner);
  await assertOwnerActive(where);
  const data = parseInput(z.array(listLinkSchema).max(50, '50 listes au plus.'), links);
  const ids = [...new Set(data.map((link) => link.listId))];
  await assertAllExist(prisma.list, ids, 'Liste');
  // An archived list linked already stays; it is not added anew.
  const linked = await prisma.listLink.findMany({ where, select: { listId: true, multiplier: true } });
  await assertListsUsable(ids.filter((id) => !linked.some((link) => link.listId === id)));
  const kept = (link: ListLinkInput) => linked.some((stored) => stored.listId === link.listId && fromDecimal(stored.multiplier) === link.multiplier);
  const small = data.findIndex((link) => link.multiplier < LIST_MULTIPLIER_MIN && !kept(link));
  if (small >= 0) throw fieldError(`links.${small}.multiplier`, LIST_MULTIPLIER_MIN_MESSAGE);
  await prisma.$transaction([
    prisma.listLink.deleteMany({ where }),
    prisma.listLink.createMany({ data: data.map((link, position) => ({ ...where, listId: link.listId, multiplier: toDecimal(link.multiplier), position })) }),
  ]);
}

/**
 * Gives a new event made of an event (a series a change of the event splits it into, a postponement) the lists of that
 * event: same lists, multipliers and order; the checklists made stay with their occurrences. Run once the new event is
 * written, in the same transaction.
 * @param {string} fromEventId Event whose lists are copied.
 * @param {string} toEventId New event.
 * @param {Pick<typeof prisma, 'listLink'> | Prisma.TransactionClient} [client] Client or transaction. Optional. Default = the scoped client.
 * @returns {Promise<void>}
 */
export async function copyEventListLinks(fromEventId: string, toEventId: string, client: Pick<typeof prisma, 'listLink'> | Prisma.TransactionClient = prisma): Promise<void> {
  const links = await client.listLink.findMany({ where: { eventId: fromEventId }, orderBy: BY_POSITION_ONLY, select: { listId: true, multiplier: true, position: true } });
  if (links.length) await client.listLink.createMany({ data: links.map((link) => ({ ...link, eventId: toEventId })) });
}

/** A task or a routine, as what its lists leave when it becomes a routine or a task. */
export type ConvertedListOwner = { taskId: string } | { routineId: string };

/**
 * Moves the lists of a task made a routine, or of a routine made a task, to the item it becomes: its list links (same
 * lists, multipliers and order) and the checklist it keeps, on the occurrence it goes to. Run inside the transaction
 * of the conversion (`inTransaction`).
 * @param {ConvertedListOwner} from Item converted.
 * @param {ConvertedListOwner} to Item it becomes.
 * @param {{ id: string, occurrenceDate: Date | null }} [checklist] Checklist kept, and its occurrence (null: a task). Optional. Default = none.
 * @returns {Promise<void>}
 */
export async function moveConvertedLists(from: ConvertedListOwner, to: ConvertedListOwner, checklist?: { id: string; occurrenceDate: Date | null }): Promise<void> {
  const off = 'taskId' in from ? { taskId: null } : { routineId: null };
  await prisma.listLink.updateMany({ where: from, data: { ...off, ...to } });
  if (checklist) await prisma.checklist.update({ where: { id: checklist.id }, data: { ...off, ...to, occurrenceDate: checklist.occurrenceDate } });
}

// Checklists -----------------------------------------------------------------------------------------------------

/** The checklists as rows kept per occurrence of an event or a routine: they follow their occurrence (`remapRows`), one per occurrence. */
export const CHECKLIST_OCCURRENCE_ROWS: OccurrenceRowStore = {
  unique: true,
  find: async (owner, query, client) =>
    (await client.checklist.findMany({ where: occurrenceRowsWhere(owner, query) as Prisma.ChecklistWhereInput, select: OWNED_ROW_SELECT })).map((row) => ownedRow(owner, row)),
  move: (owner, ids, to, day, client) => client.checklist.updateMany({ where: { id: { in: [...ids] } }, data: occurrenceRowMove(owner, to, day) as Prisma.ChecklistUncheckedUpdateManyInput }),
};

/**
 * Checklists started (one item ticked at least) that a deletion takes: those of the tasks and routines deleted, and of
 * the occurrences deleted (those not started go too, uncounted).
 * @param {GoneComments} gone Routines and occurrences deleted.
 * @param {readonly string[]} [taskIds] Tasks deleted. Optional. Default = none.
 * @returns {Promise<number>} Checklists.
 */
export async function startedChecklistsLost(gone: GoneComments, taskIds: readonly string[] = []): Promise<number> {
  const any = [...goneOccurrenceRowsWhere(gone), ...(taskIds.length ? [{ taskId: { in: [...taskIds] } }] : [])] as Prisma.ChecklistWhereInput[];
  return any.length ? prisma.checklist.count({ where: { OR: any, items: { some: { checkedAt: { not: null } } } } }) : 0;
}

/**
 * Deletes the checklists of occurrences of routines and events deleted (whole items: in cascade).
 * @param {Pick<GoneComments, 'routines' | 'events'>} gone Occurrences deleted.
 * @param {Prisma.TransactionClient} client Client or transaction.
 * @returns {Promise<void>}
 */
export async function deleteGoneChecklists(gone: Pick<GoneComments, 'routines' | 'events'>, client: Prisma.TransactionClient): Promise<void> {
  const checklists = goneOccurrenceRowsWhere(gone) as Prisma.ChecklistWhereInput[];
  if (checklists.length) await client.checklist.deleteMany({ where: { OR: checklists } });
}

/**
 * Occurrence the checklist of an owner is on: the day of an occurrence of a routine or of a recurring event; none for a
 * one-off event (its single occurrence, as its comments: whatever day is given, its list stays when its date changes)
 * nor for a task.
 * @param {ListOwner} owner Owner.
 * @returns {Promise<Date | null>} Occurrence.
 */
async function checklistDay(owner: ListOwner): Promise<Date | null> {
  if ('routineId' in owner) return parseOptionalDay(owner.occurrenceDate);
  if (!('eventId' in owner)) return null;
  const event = await prisma.calendarEvent.findUnique({ where: { id: owner.eventId }, select: { recurrence: true } });
  return parseOptionalDay(event?.recurrence ? owner.occurrenceDate : null);
}

/**
 * Where clause of the checklist of an owner on its occurrence (`checklistDay`).
 * @param {ListOwner} owner Owner.
 * @param {Date | null} occurrence Its occurrence.
 * @returns {Prisma.ChecklistWhereInput} Where clause.
 */
const listWhere = (owner: ListOwner, occurrence: Date | null): Prisma.ChecklistWhereInput => ({ ...ownerScope(owner), ...('taskId' in owner ? {} : { occurrenceDate: occurrence }) });

/**
 * Items of lists summed into rows of a checklist (same product, or same label and unit, make one row), with their
 * sources.
 * @param {ListPart[]} parts Parts.
 * @returns {object[]} Rows.
 */
function summedRows(parts: ListPart[]) {
  const rows = new Map<
    string,
    { productId: string | null; label: string; categoryId: string | null; quantity: number | null; unitId: string | null; note: string | null; consumable: boolean; sources: ListSource[] }
  >();
  for (const part of parts) {
    const key = productKey(part);
    const row = rows.get(key);
    if (row) {
      Object.assign(row, summedPart(row, part));
      // Used up when one of its parts is.
      row.consumable ||= part.consumable;
    } else
      rows.set(key, {
        productId: part.productId,
        label: part.label,
        categoryId: part.categoryId,
        quantity: part.quantity,
        unitId: part.unitId,
        note: part.note,
        consumable: part.consumable,
        sources: withSource([], part),
      });
  }
  return [...rows.values()].map((row, position) => ({
    productId: row.productId,
    label: row.label,
    categoryId: row.categoryId,
    quantity: toDecimal(row.quantity),
    unitId: row.unitId,
    note: row.note,
    consumable: row.consumable,
    sources: { create: sourceRows(row.sources) },
    position,
  }));
}

/**
 * Checklist of a routine or an event occurrence, or of a task: the one made already, else made now of its lists
 * (none without lists).
 * @param {ListOwner} owner Owner.
 * @returns {Promise<Checklist | null>} Checklist.
 */
export async function checklist(owner: ListOwner): Promise<Checklist | null> {
  const occurrence = await checklistDay(owner);
  const existing = await prisma.checklist.findFirst({ where: listWhere(owner, occurrence) });
  if (existing) return existing;
  const ownerOnly = ownerScope(owner);
  await assertOwner(ownerOnly);
  // The archived lists and the drafts do not fill checklists.
  const parts = await listPartsOf(ownerOnly);
  if (!parts) return null;
  try {
    return await prisma.checklist.create({ data: { ...ownerOnly, occurrenceDate: occurrence, items: { create: summedRows(parts) } } });
  } catch (error) {
    // Made at the same time by another request: that one.
    if (isUniqueConflict(error)) return prisma.checklist.findFirst({ where: listWhere(owner, occurrence) });
    throw error;
  }
}

/**
 * Makes a checklist again from the lists of its owner (ticks and changes lost; what its ticked items took out of the
 * stock given back).
 * @param {string} id Checklist.
 * @returns {Promise<Checklist>} Checklist.
 */
export async function resetChecklist(id: string): Promise<Checklist> {
  const checklist = await findOrNotFound(prisma.checklist, id, 'Liste à cocher');
  await assertChecklistsOpen({ id });
  const parts = (await listPartsOf(ownerScope(checklist))) ?? [];
  return prisma.$transaction(async (tx) => {
    // What its ticked items took out of the stock is given back.
    await releaseChecklistStock(tx, (await tx.checklistItem.findMany({ where: { checklistId: id }, select: { id: true } })).map((item) => item.id));
    await tx.checklistItem.deleteMany({ where: { checklistId: id } });
    return tx.checklist.update({ where: { id }, data: { items: { create: summedRows(parts) } } });
  });
}

/**
 * Adds a list (times a multiplier) to a checklist, summed with its items.
 * @param {string} id Checklist.
 * @param {string} listId List.
 * @param {number} multiplier Times.
 * @returns {Promise<void>}
 */
export async function addListToChecklist(id: string, listId: string, multiplier: number): Promise<void> {
  await assertExists(prisma.checklist, id, 'Liste à cocher');
  await assertChecklistsOpen({ id });
  await assertListsUsable([listId]);
  const parts = await partsOf([{ listId, multiplier: parseInput(newListMultiplierSchema, multiplier) }]);
  await prisma.$transaction(async (tx) => {
    const items = await tx.checklistItem.findMany({ where: { checklistId: id }, include: WITH_SOURCES });
    const byKey = new Map(items.map((item) => [productKey(item), item]));
    let position = items.reduce((max, item) => Math.max(max, item.position), -1) + 1;
    for (const part of parts) {
      const key = productKey(part);
      const item = byKey.get(key);
      if (item) {
        const sum = storedSum(item.quantity, item.sources, part);
        byKey.set(
          key,
          // Used up when one of its parts is, as when the list is made.
          await tx.checklistItem.update({
            where: { id: item.id },
            data: { quantity: toDecimal(sum.quantity), sources: sourcesSet(sum.sources), consumable: item.consumable || part.consumable },
            include: WITH_SOURCES,
          }),
        );
        // Ticked already: what it now takes out of the stock follows (the complement goes out).
        if (item.checkedAt) {
          await releaseChecklistStock(tx, [item.id]);
          await syncChecklistStock(tx, [item.id], true);
        }
      } else {
        byKey.set(
          key,
          await tx.checklistItem.create({
            data: {
              checklistId: id,
              productId: part.productId,
              label: part.label,
              categoryId: part.categoryId,
              quantity: toDecimal(part.quantity),
              unitId: part.unitId,
              note: part.note,
              consumable: part.consumable,
              sources: { create: sourceRows(withSource([], part)) },
              position,
            },
            include: WITH_SOURCES,
          }),
        );
        position += 1;
      }
    }
  });
}

/**
 * Loads an item of a checklist or throws NOT_FOUND.
 * @param {string} id Item.
 * @returns {Promise<ChecklistItem>} Item.
 */
function findChecklistItem(id: string): Promise<ChecklistItem> {
  return findOrNotFound(prisma.checklistItem, id, 'Élément');
}

/**
 * Adds an item of its own to a checklist, last.
 * @param {string} checklistId Checklist.
 * @param {ListItemInput} input Item.
 * @returns {Promise<ChecklistItem>} Item.
 */
export async function addChecklistItem(checklistId: string, input: ListItemInput): Promise<ChecklistItem> {
  await assertExists(prisma.checklist, checklistId, 'Liste à cocher');
  await assertChecklistsOpen({ id: checklistId });
  const data = parseInput(checklistItemSchema, input);
  await assertProducts([data]);
  const position = await nextPositionIn('checklistItem', { checklistId });
  return prisma.checklistItem.create({ data: { ...itemFields(data), checklistId, position } });
}

/**
 * Changes some fields of an item of a checklist (`undefined`: unchanged), checked as the whole item; only what the
 * fields given refer to is checked again, and only those fields are written. Ticked, the stock follows a change of its
 * product, quantity or « consommable ».
 * @param {string} id Item.
 * @param {Partial<ListItemInput>} changes Fields given.
 * @returns {Promise<ChecklistItem>} Item.
 */
export async function updateChecklistItem(id: string, changes: Partial<ListItemInput>): Promise<ChecklistItem> {
  const current = await findChecklistItem(id);
  await assertChecklistsOpen({ id: current.checklistId });
  const { values } = checkedPatch(checklistItemSchema, storedItem(current), changes);
  await assertGivenItemRefs(values, changes, current);
  const data = givenColumns(itemFields(values), changes);
  const stockFields = current.productId !== values.productId || fromDecimal(current.quantity) !== values.quantity || current.consumable !== values.consumable;
  if (!current.checkedAt || !stockFields) return prisma.checklistItem.update({ where: { id }, data });
  // Ticked: what it took out of the stock is given back, then what it now takes goes out.
  return prisma.$transaction(async (tx) => {
    await releaseChecklistStock(tx, [id]);
    const updated = await tx.checklistItem.update({ where: { id }, data });
    await syncChecklistStock(tx, [id], true);
    return updated;
  });
}

/**
 * Ticks or unticks items of checklists.
 * @param {string[]} ids Items.
 * @param {boolean} checked Ticked.
 * @returns {Promise<void>}
 */
export async function setChecklistItemsChecked(ids: string[], checked: boolean): Promise<void> {
  await assertChecklistsOpen({ items: { some: { id: { in: ids } } } });
  await prisma.$transaction(async (tx) => {
    await tx.checklistItem.updateMany({ where: { id: { in: ids } }, data: { checkedAt: checked ? new Date() : null } });
    // Ticked, what is used up is taken from the stock (given back when unticked).
    await syncChecklistStock(tx, ids, checked);
  });
}

/**
 * Removes an item of a checklist (what it took out of the stock given back).
 * @param {string} id Item.
 * @returns {Promise<void>}
 */
export async function deleteChecklistItem(id: string): Promise<void> {
  await assertChecklistsOpen({ id: (await findChecklistItem(id)).checklistId });
  await prisma.$transaction(async (tx) => {
    // What it took out of the stock is given back.
    await releaseChecklistStock(tx, [id]);
    await tx.checklistItem.delete({ where: { id } });
  });
}
