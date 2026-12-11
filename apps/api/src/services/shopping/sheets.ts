import {
  addQuantities,
  checklistItemSchema,
  clipText,
  itemNoteSchema,
  mapById,
  MARKDOWN_MAX,
  parseOptionalDay,
  LINK_LOOP_MESSAGE,
  productKey,
  QUANTITY_MAX,
  quantitySchema,
  sheetCategorySchema,
  type SheetInput,
  type SheetItemInput,
  sheetItemSchema,
  type SheetChildInput,
  sheetChildSchema,
  type SheetLinkInput,
  sheetLinkSchema,
  newSheetMultiplierSchema,
  SHEET_MULTIPLIER_MIN,
  SHEET_MULTIPLIER_MIN_MESSAGE,
  sheetSchema,
  type SheetSource,
  sheetWouldLoop,
  type ItemTarget,
  shoppingItemSchema,
} from '@ordo/shared';
import { z } from 'zod';
import { inTransaction, prisma } from '../../db';
import { currentWorkspaceId } from '../../workspace-context';
import { Prisma, type Sheet, type SheetCategory, type SheetItem, type Checklist, type ChecklistItem, type ShoppingItem, type ShoppingList } from '../../generated/prisma/client';
import { clientError, fieldError, isUniqueConflict, orNotFound, parseInput } from '../../graphql/errors';
import { BY_POSITION, BY_POSITION_ONLY, nextPositionIn } from '../core/ordering';
import { copyOf, createList, editablePlace, type ItemPlace, listPlace, tasksClosed } from './shopping';
import { holderItems, OUT_OF_DELIVERY } from './holders';
import { assertPeople, peopleData, peopleIds, withPeople, type WithPeople } from './people';
import { releaseChecklistStock, syncChecklistStock } from './stock';
import { assertAllExist, assertExists, deleteOrNotFound, findOrNotFound } from '../core/lookup';
import { assertNoneArchived, assertNotArchived, assertActive, refuseArchived, activeIds, findActive } from '../core/archive';
import { assertActiveRefs, assertProductsActive, type ShoppingRefs } from './refs';
import { createLabelService, type LabelRows } from '../core/labels';
import { linkedSavedCountdowns } from '../tasks/saved-countdowns';
import { deleteOrphanIcons, resolveIconUpdate, storeIcon } from '../core/icons';
import { connectIds } from '../core/relations';
import { fromDecimal, toDecimal } from '../core/decimal';
import { itemsToBuy } from './list-stock';
import { lockListItems, partsOf, readSources, sourceRows, SOURCES_ORDER, withSource, type SheetPart, type StoredSource } from './sheet-parts';
import { goneOccurrenceRowsWhere, type GoneComments } from '../core/comments';
import { occurrenceRowMove, occurrenceRowsWhere, ownedRow, OWNED_ROW_SELECT, type OccurrenceRowStore } from '../core/occurrence-rows';
import { checkedPatch, givenColumns, patchGives } from '../core/patch';
import { LOCKS, lockUntilCommit } from '../core/locks';

/** What a checklist belongs to: a routine or an event (one occurrence), or a task. */
export type SheetOwner = { routineId: string; occurrenceDate: string } | { eventId: string; occurrenceDate: string } | { taskId: string };

/**
 * Checks the products and categories items refer to, and refuses the archived ones (and archived store, storage mode,
 * unit) newly given.
 * @param {SheetItemInput[]} items Items.
 * @param {ShoppingRefs | null} [current] What the item changed has now (still valid when archived). Optional. Default = new items.
 * @returns {Promise<void>}
 */
async function assertProducts(items: SheetItemInput[], current?: ShoppingRefs | null): Promise<void> {
  const ids = [...new Set(items.flatMap((item) => (item.productId ? [item.productId] : [])))];
  await assertAllExist(prisma.shoppingProduct, ids, 'Produit');
  const categories = [...new Set(items.flatMap((item) => (item.categoryId ? [item.categoryId] : [])))];
  await assertAllExist(prisma.shoppingCategory, categories, 'Catégorie');
  for (const item of items)
    await assertActiveRefs({ productId: item.productId, categoryId: item.categoryId, storeId: item.storeId, storageId: item.perishable ? item.storageId : null, unitId: item.unitId || null }, current);
}

/**
 * Checks what the fields given of an item of a sheet or of a checklist refer to, as `assertProducts` does for a whole
 * one: its product and category exist, and its product, category, store, storage mode and unit are not newly archived;
 * its people, when given. The fields left as stored are not read again (those it has stay valid).
 * @param {SheetItemInput} values Item once patched.
 * @param {Partial<SheetItemInput>} changes Fields given.
 * @param {ShoppingRefs} current What the item has now.
 * @returns {Promise<void>}
 */
async function assertGivenItemRefs(values: SheetItemInput, changes: Partial<SheetItemInput>, current: ShoppingRefs): Promise<void> {
  /**
   * Value of a field when the patch gives it (else null: nothing to check).
   * @param {keyof SheetItemInput} field Field.
   * @param {string | null | undefined} value Value once patched.
   * @returns {string | null} Value to check.
   */
  const given = (field: keyof SheetItemInput, value: string | null | undefined) => (patchGives(changes, [field]) ? (value ?? null) : null);
  const productId = given('productId', values.productId);
  const categoryId = given('categoryId', values.categoryId);
  await assertExists(prisma.shoppingProduct, productId, 'Produit');
  await assertExists(prisma.shoppingCategory, categoryId, 'Catégorie');
  const storageId = patchGives(changes, ['perishable', 'storageId']) && values.perishable ? (values.storageId ?? null) : null;
  await assertActiveRefs({ productId, categoryId, storeId: given('storeId', values.storeId), storageId, unitId: given('unitId', values.unitId || null) }, current);
  if (patchGives(changes, ['memberIds', 'relationIds'])) await assertPeople(values);
}

/**
 * Item of a sheet or of a checklist as stored, in the shape of its schema.
 * @param {SheetItem | ChecklistItem} item Item.
 * @returns {SheetItemInput} Item.
 */
const storedItem = (item: Pick<ChecklistItem, 'productId' | 'categoryId' | 'quantity' | 'unitId' | 'note' | 'consumable'> & { label: string | null }): SheetItemInput => ({
  productId: item.productId,
  label: item.label ?? '',
  categoryId: item.categoryId,
  quantity: fromDecimal(item.quantity),
  unitId: item.unitId,
  note: item.note,
  consumable: item.consumable,
});

/**
 * Loads a sheet that can be changed: NOT_FOUND, or BAD_USER_INPUT when it is archived (read only).
 * @param {string} id Sheet.
 * @returns {Promise<Sheet>} Sheet.
 */
function findOpenSheet(id: string): Promise<Sheet> {
  return findActive(prisma.sheet, id, 'Liste');
}

/**
 * Refuses the archived sheets used to fill a list (BAD_USER_INPUT).
 * @param {string[]} ids Sheets.
 * @returns {Promise<void>}
 */
const assertSheetsUsable = (ids: string[]): Promise<void> => assertNoneArchived('SHEET', ids);

/**
 * Fields of an item of a sheet or of a checklist.
 * @param {SheetItemInput} item Item.
 * @returns {object} Fields.
 */
const itemFields = (item: SheetItemInput) => ({
  productId: item.productId,
  label: item.label,
  categoryId: item.categoryId,
  quantity: toDecimal(item.quantity),
  unitId: item.unitId || null,
  note: item.note?.trim() || null,
  consumable: item.consumable,
});
/**
 * Columns of an item of a sheet (people apart): those of a checklist item, and its store, link, conservation, optional.
 * @param {SheetItemInput} item Item.
 * @returns {object} Columns.
 */
const sheetItemColumns = (item: SheetItemInput) => ({
  ...itemFields(item),
  storeId: item.storeId ?? null,
  url: item.url ?? null,
  perishable: item.perishable ?? false,
  // A storage mode only for what is perishable.
  storageId: item.perishable ? (item.storageId ?? null) : null,
  optional: item.optional ?? false,
});

/**
 * Fields of an item of a sheet: those of a checklist item, and those of the shopping items (store, link, conservation,
 * whom it is for, optional).
 * @param {SheetItemInput} item Item.
 * @param {'connect' | 'set'} mode People connected on creation, or replacing the previous ones.
 * @returns {object} Fields.
 */
const sheetItemFields = (item: SheetItemInput, mode: 'connect' | 'set') => ({ ...sheetItemColumns(item), ...peopleData(item, mode) });

/**
 * Checks the categories of a sheet.
 * @param {string[]} ids Categories.
 * @param {string[]} [current] Categories it has now (still valid when archived). Optional. Default = none.
 * @returns {Promise<string[]>} Categories, without duplicates.
 */
async function assertCategories(ids: string[], current: string[] = []): Promise<string[]> {
  return activeIds(prisma.sheetCategory, ids, 'Catégorie', { keep: current, field: 'categoryIds' });
}

/** Image of a sheet given with a change: a new file, or the current one removed. */
export interface SheetIconChange {
  icon?: File | null;
  removeIcon?: boolean | null;
}

/**
 * Creates a sheet, last of the list (its items are added on its page), with its image when one is given.
 * @param {SheetInput & SheetIconChange} input Sheet, and its image. Optional image.
 * @returns {Promise<Sheet>} Sheet.
 */
export async function createSheet({ icon, removeIcon: _removeIcon, ...input }: SheetInput & SheetIconChange): Promise<Sheet> {
  const data = await newSheetData(input);
  const iconId = icon ? await storeIcon(icon) : null;
  return prisma.sheet.create({ data: { ...data, iconId, position: await nextPositionIn('sheet') } });
}

/**
 * Columns of a new sheet, checked: its project and categories not archived, but those kept (already its own, a copy).
 * @param {SheetInput} input Sheet.
 * @param {{ projectId: string | null, categoryIds: string[] } | null} [kept] Project and categories kept even archived. Optional. Default = none.
 * @returns {Promise<object>} Columns, without position.
 */
async function newSheetData(input: SheetInput, kept: { projectId: string | null; categoryIds: string[] } | null = null) {
  const data = parseInput(sheetSchema, input);
  await assertActive(prisma.project, data.projectId, 'Projet', { keep: kept?.projectId, field: 'projectId' });
  const categories = await assertCategories(data.categoryIds, kept?.categoryIds);
  return { label: data.label, color: data.color, note: data.note || null, portions: data.portions, projectId: data.projectId, categories: { connect: connectIds(categories) } };
}

/**
 * Changes some fields of a sheet (`undefined`: unchanged; a null color, note, portions or project: none): its name,
 * color, note, portions, project and categories, checked as the whole sheet; the project and the categories checked when given, and only the
 * fields given written; its image replaced or removed when given (the image left without use deleted).
 * @param {string} id Sheet.
 * @param {Partial<SheetInput> & SheetIconChange} changes Fields given, and its image.
 * @returns {Promise<Sheet>} Sheet.
 */
export async function updateSheet(id: string, { icon, removeIcon, ...changes }: Partial<SheetInput> & SheetIconChange): Promise<Sheet> {
  const sheet = await orNotFound(prisma.sheet.findUnique({ where: { id }, include: { categories: { select: { id: true } } } }), 'Liste');
  refuseArchived(sheet);
  const current = sheet.categories.map((category) => category.id);
  const { values } = checkedPatch(sheetSchema, { label: sheet.label, color: sheet.color, note: sheet.note, portions: sheet.portions, projectId: sheet.projectId, categoryIds: current }, changes);
  if (patchGives(changes, ['projectId'])) await assertActive(prisma.project, values.projectId, 'Projet', { keep: sheet.projectId, field: 'projectId' });
  const categories = patchGives(changes, ['categoryIds']) ? await assertCategories(values.categoryIds, current) : null;
  const iconId = await resolveIconUpdate(sheet.iconId, { icon, removeIcon });
  const updated = await prisma.sheet.update({
    where: { id },
    data: {
      ...givenColumns({ label: values.label, color: values.color, note: values.note || null, portions: values.portions, projectId: values.projectId }, changes),
      ...(iconId !== undefined && { iconId }),
      ...(categories && { categories: { set: connectIds(categories) } }),
    },
  });
  if (iconId !== undefined) await deleteOrphanIcons([sheet.iconId]);
  return updated;
}

/**
 * Copies a sheet (same label, color, image and portions) with its items (the sheets it contains too) and saved timers,
 * last of the list, in one go; its project and categories are kept even archived.
 * @param {string} id Sheet.
 * @returns {Promise<Sheet>} Copy.
 */
export async function duplicateSheet(id: string): Promise<Sheet> {
  const sheet = await orNotFound(prisma.sheet.findUnique({ where: { id }, include: { items: { orderBy: BY_POSITION, include: withPeople }, categories: { select: { id: true } } } }), 'Liste');
  refuseArchived(sheet);
  const categoryIds = sheet.categories.map((category) => category.id);
  // Its project and categories go with it, even archived (they are already its own).
  const data = await newSheetData({ label: sheet.label, color: sheet.color, note: sheet.note, portions: sheet.portions, projectId: sheet.projectId, categoryIds }, { projectId: sheet.projectId, categoryIds });
  // The sheet, its saved timers and its items at once: a copy is whole or not made.
  return prisma.$transaction(async (tx) => {
    // The same image (an image may be used by several rows).
    const copy = await tx.sheet.create({ data: { ...data, iconId: sheet.iconId, position: await nextPositionIn('sheet', {}, tx), savedCountdowns: await linkedSavedCountdowns('SHEET', id, tx) } });
    for (const item of sheet.items)
      await tx.sheetItem.create({
        data: {
          sheetId: copy.id,
          productId: item.productId,
          label: item.label,
          // A sheet it contains: the copy contains it too (no loop: nothing contains the copy).
          childSheetId: item.childSheetId,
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
          members: { connect: item.members },
          relations: { connect: item.relations },
        },
      });
    return copy;
  });
}

/**
 * Deletes a sheet (its links to routines, events and tasks with it, and the lines of the sheets that contain it; its
 * image when nothing else uses it; the lists made of it stay, their sources keeping its label).
 * @param {string} id Sheet.
 * @returns {Promise<void>}
 */
export async function deleteSheet(id: string): Promise<void> {
  const sheet = await prisma.sheet.findUnique({ where: { id }, select: { iconId: true } });
  await deleteOrNotFound(prisma.sheet.deleteMany({ where: { id } }), 'Liste');
  // Its image, when nothing else uses it.
  await deleteOrphanIcons([sheet?.iconId]);
}

/**
 * Adds an item to a sheet, last.
 * @param {string} sheetId Sheet.
 * @param {SheetItemInput} input Item.
 * @returns {Promise<SheetItem>} Item.
 */
export async function addSheetItem(sheetId: string, input: SheetItemInput): Promise<SheetItem> {
  await findOpenSheet(sheetId);
  const data = parseInput(sheetItemSchema, input);
  await assertProducts([data]);
  await assertPeople(data);
  const position = await nextPositionIn('sheetItem', { sheetId });
  return prisma.sheetItem.create({ data: { ...sheetItemFields(data, 'connect'), sheetId, position } });
}

/**
 * Adds products to a sheet (their category and unit), last.
 * @param {string} sheetId Sheet.
 * @param {string[]} productIds Products.
 * @returns {Promise<number>} Items added.
 */
export async function addSheetProducts(sheetId: string, productIds: string[]): Promise<number> {
  await findOpenSheet(sheetId);
  await assertProductsActive(productIds);
  const products = await prisma.shoppingProduct.findMany({ where: { id: { in: [...new Set(productIds)] } }, orderBy: { label: 'asc' }, include: withPeople });
  const position = await nextPositionIn('sheetItem', { sheetId });
  const start = position;
  // Each with its people (many-to-many: created one by one).
  await prisma.$transaction(
    products.map((product, index) =>
      prisma.sheetItem.create({
        data: {
          sheetId,
          productId: product.id,
          label: product.label,
          categoryId: product.categoryId,
          quantity: product.quantity,
          unitId: product.unitId,
          consumable: product.consumable,
          storeId: product.storeId,
          url: product.url,
          perishable: product.perishable,
          storageId: product.storageId,
          position: start + index,
          members: { connect: product.members },
          relations: { connect: product.relations },
        },
      }),
    ),
  );
  return products.length;
}

/** Refusal of a change of the fields of an item on a line that is a sheet (only its multiplier changes). */
export const SHEET_LINE_MESSAGE = 'Cette ligne est une liste : seul son multiplicateur se change.';

/**
 * Changes some fields of an item of a sheet (`undefined`: unchanged), checked as the whole item; only what the fields
 * given refer to is checked again, and only those fields are written (its storage mode with whether it perishes).
 * @param {string} id Item.
 * @param {Partial<SheetItemInput>} changes Fields given.
 * @returns {Promise<SheetItem>} Item.
 */
export async function updateSheetItem(id: string, changes: Partial<SheetItemInput>): Promise<SheetItem> {
  const current = await orNotFound(prisma.sheetItem.findUnique({ where: { id }, include: withPeople }), 'Élément');
  await assertNotArchived('SHEET', current.sheetId);
  if (current.childSheetId) throw clientError('BAD_USER_INPUT', SHEET_LINE_MESSAGE);
  const stored = { ...storedItem(current), storeId: current.storeId, url: current.url, perishable: current.perishable, storageId: current.storageId, optional: current.optional, ...peopleIds(current) };
  const { values } = checkedPatch(sheetItemSchema, stored, changes);
  await assertGivenItemRefs(values, changes, current);
  return prisma.sheetItem.update({
    where: { id },
    data: { ...givenColumns(sheetItemColumns(values), changes, [['perishable', 'storageId']]), ...(patchGives(changes, ['memberIds', 'relationIds']) && peopleData(values, 'set')) },
  });
}

/**
 * Sheets each sheet of the workspace contains (its lines that are sheets).
 * @returns {Promise<Map<string, string[]>>} Sheets contained, by sheet.
 */
async function childrenBySheet(): Promise<Map<string, string[]>> {
  const lines = await prisma.sheetItem.findMany({ where: { childSheetId: { not: null } }, select: { sheetId: true, childSheetId: true } });
  const children = new Map<string, string[]>();
  for (const line of lines) children.set(line.sheetId, [...(children.get(line.sheetId) ?? []), line.childSheetId!]);
  return children;
}

/**
 * Puts a sheet inside a sheet, times a multiplier, last (a live link: its items are unfolded wherever the sheet is
 * used). The sheet put inside exists and is not archived; a loop (the sheet itself, or a sheet that contains it, even
 * through others) is refused (« Ce lien créerait une boucle. », under `childSheetId`). The check and the line are
 * written in one transaction holding the lock of the workspace (`LOCKS.sheetChildren`).
 * @param {string} sheetId Sheet.
 * @param {SheetChildInput} input Sheet put inside, and its multiplier.
 * @returns {Promise<SheetItem>} Line.
 */
export async function addSheetChild(sheetId: string, input: SheetChildInput): Promise<SheetItem> {
  await findOpenSheet(sheetId);
  const data = parseInput(sheetChildSchema, input);
  await assertActive(prisma.sheet, data.childSheetId, 'Liste', { field: 'childSheetId' });
  return inTransaction(async () => {
    // One at a time in a workspace: two sheets put inside each other at once cannot close a loop.
    await lockUntilCommit(prisma, LOCKS.sheetChildren, currentWorkspaceId());
    const children = await childrenBySheet();
    if (sheetWouldLoop((id) => children.get(id) ?? [], sheetId, data.childSheetId)) throw fieldError('childSheetId', LINK_LOOP_MESSAGE);
    const position = await nextPositionIn('sheetItem', { sheetId });
    return prisma.sheetItem.create({ data: { sheetId, label: null, childSheetId: data.childSheetId, multiplier: toDecimal(data.multiplier), position } });
  });
}

/** Refusal of a multiplier given to a line of a sheet that is an item of its own (not a sheet). */
export const NOT_A_SHEET_LINE_MESSAGE = 'Cette ligne n’est pas une liste : elle n’a pas de multiplicateur.';

/**
 * Changes how many times a line of a sheet takes the sheet it contains (0,25 to 999); refused in an archived sheet and
 * on a line that is not a sheet.
 * @param {string} id Line.
 * @param {number} multiplier Times.
 * @returns {Promise<SheetItem>} Line.
 */
export async function setSheetChildMultiplier(id: string, multiplier: number): Promise<SheetItem> {
  const line = await findOrNotFound(prisma.sheetItem, id, 'Élément');
  await assertNotArchived('SHEET', line.sheetId);
  if (!line.childSheetId) throw clientError('BAD_USER_INPUT', NOT_A_SHEET_LINE_MESSAGE);
  const times = parseInput(newSheetMultiplierSchema, multiplier);
  return prisma.sheetItem.update({ where: { id }, data: { multiplier: toDecimal(times) } });
}

/**
 * Removes items of a sheet (their comments with them).
 * @param {string[]} ids Items.
 * @returns {Promise<void>}
 */
export async function deleteSheetItems(ids: string[]): Promise<void> {
  const items = await prisma.sheetItem.findMany({ where: { id: { in: ids } }, select: { sheetId: true } });
  await assertNoneArchived('SHEET', [...new Set(items.map((item) => item.sheetId))]);
  await prisma.sheetItem.deleteMany({ where: { id: { in: ids } } });
}

/** Writes of the categories of the sheets. */
export const SHEET_CATEGORY_ROWS: LabelRows<SheetCategory> = {
  insertOne: (data) => prisma.sheetCategory.create({ data: data as Prisma.SheetCategoryUncheckedCreateInput }),
  writeOne: (id, data) => prisma.sheetCategory.update({ where: { id }, data }),
  removeById: (id) => prisma.sheetCategory.deleteMany({ where: { id } }),
};

/** Categories of the sheets; the sheets of a deleted one stay, without it. */
export const sheetCategories = createLabelService<SheetCategory>('sheetCategory', SHEET_CATEGORY_ROWS, { notFound: 'Catégorie', conflict: 'Une catégorie porte déjà ce libellé.' }, { schema: sheetCategorySchema });

/**
 * Part as a shopping item takes it: its label and note cut to the text sizes (texts saved before
 * them may be longer), its quantity capped, then checked by the shopping item schemas.
 * @param {SheetPart} part Part.
 * @returns {SheetPart} Part that fits a shopping item.
 */
function fitForShopping(part: SheetPart): SheetPart {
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
 * A part of a sheet added to a row that has the same product (or the same label and unit): its quantity added, the sheet
 * noted with its share. The one sum of the lists made of sheets (checklists, shopping lists).
 * @param {{ quantity: number | null, sources: SheetSource[] }} row Row.
 * @param {SheetPart} part Part.
 * @returns {{ quantity: number | null, sources: SheetSource[] }} Quantity and sources of the row.
 */
const summedPart = (row: { quantity: number | null; sources: SheetSource[] }, part: SheetPart): { quantity: number | null; sources: SheetSource[] } => ({
  quantity: addQuantities(row.quantity, part.quantity),
  sources: withSource(row.sources, part),
});

/**
 * `summedPart` of a stored row (its quantity and its sources as the database keeps them).
 * @param {Prisma.Decimal | null} quantity Quantity stored.
 * @param {readonly StoredSource[]} sources Sources stored, in their order.
 * @param {SheetPart} part Part.
 * @returns {{ quantity: number | null, sources: SheetSource[] }} Quantity and sources of the row.
 */
const storedSum = (quantity: Prisma.Decimal | null, sources: readonly StoredSource[], part: SheetPart) => summedPart({ quantity: fromDecimal(quantity), sources: readSources(sources) }, part);

/**
 * Sources of an item written again (its rows replaced, in their order), in a nested update.
 * @param {readonly SheetSource[]} sources Sources.
 * @returns {object} Relation update.
 */
const sourcesSet = (sources: readonly SheetSource[]) => ({ deleteMany: {}, create: sourceRows(sources) });

/** Include of the sources of an item, in their order. */
const WITH_SOURCES = { sources: SOURCES_ORDER } as const;

// Shopping lists ----------------------------------------------------------------------------------------------------

/** What adding sheets to a shopping list did: their shares that add something (or have no quantity), and those the stock covers. */
export interface SheetsAdded {
  added: number;
  covered: number;
}

/** A share of a sheet in an item while sheets are added: what it asks for, and whether it is to write. */
interface NeedShare {
  /** Its row, once written. */
  id?: string;
  sheetId: string | null;
  label: string;
  needed: number | null;
  /** Its place among the sources of its item. */
  position: number;
  changed: boolean;
}

/**
 * Adds parts of sheets to a shopping list or an order: each part is summed with the item of its holder (the list, or
 * the order without list) not bought yet of the same product (or same label and unit), its need added to the share of
 * the sheet added (`needed`, a row per item and sheet, kept with its id), else a new item is added in the place,
 * wanting nothing by hand (a product with its fields). Added to an order of a list, a part goes on the list and into
 * the order, as the products added to it: the item it is summed with is one of the order first, else one in no order
 * (put in the order: never one paid with its list, a part is summed with items not bought yet only), else a new item
 * is made in the order; an item of another order is never touched (the same product ordered from two stores). What
 * the items are to buy is read from it (`itemsToBuy`), never stored. Under the lock of the holder (`LOCKS.shoppingListItems`, the items read
 * after it): two sheets added at once are summed one after the other.
 * @param {ItemPlace} place List, order and holder of the items added (`editablePlace`, `listPlace`).
 * @param {SheetPart[]} parts Parts, fitted for shopping, in their order.
 * @param {readonly string[]} sheetIds Sheets added (those counted in the answer).
 * @returns {Promise<SheetsAdded>} Shares of these sheets that add something (or have no quantity), and those the stock covers.
 */
async function addPartsToList(place: ItemPlace, parts: SheetPart[], sheetIds: readonly string[]): Promise<SheetsAdded> {
  const products = await prisma.shoppingProduct.findMany({ where: { id: { in: parts.flatMap((part) => (part.productId ? [part.productId] : [])) } }, include: withPeople });
  const productById = mapById(products);
  return inTransaction(async () => {
    // One at a time on a holder: two sheets added at once read the items the other wrote.
    await lockListItems(prisma, place.holderId);
    const items = await prisma.shoppingItem.findMany({
      where: { ...holderItems(place.holderId), purchasedAt: null },
      select: { id: true, productId: true, label: true, unitId: true, optional: true, orderId: true, sources: { select: { id: true, sheetId: true, label: true, needed: true, position: true }, ...SOURCES_ORDER } },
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
                // Wanted by its sheet only.
                wanted: null,
                unitId: part.unitId ?? product.unitId,
                // The fields of the sheet item, those of the product without them.
                storeId: part.storeId ?? product.storeId,
                url: part.url ?? product.url,
                perishable: part.perishable || product.perishable,
                storageId: part.storageId ?? product.storageId,
                optional: part.optional,
                ...(part.memberIds.length || part.relationIds.length ? { members: { connect: connectIds(part.memberIds) }, relations: { connect: connectIds(part.relationIds) } } : {}),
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
                members: { connect: connectIds(part.memberIds) },
                relations: { connect: connectIds(part.relationIds) },
                position,
              },
            });
        position += 1;
        row = { id: created.id, productId: created.productId, label: created.label, unitId: created.unitId, optional: created.optional, orderId: created.orderId, wasOptional: created.optional, sources: [], shares: [] };
        rows.push(row);
        byKey.set(key, row);
      } else {
        // Optional only while every sheet it comes from says so.
        row.optional = row.optional && part.optional;
        if (place.orderId && row.orderId === null) {
          row.orderId = place.orderId;
          moved.add(row.id);
        }
      }
      const own = row.shares.find((share) => share.sheetId === part.sheetId);
      if (own) Object.assign(own, { needed: addQuantities(own.needed, part.quantity), changed: true });
      // A new source after the others (never at the place of one).
      else row.shares.push({ sheetId: part.sheetId, label: part.sheetLabel, needed: part.quantity, position: Math.max(-1, ...row.shares.map((share) => share.position)) + 1, changed: true });
      touched.add(row);
    }
    if (moved.size) await prisma.shoppingItem.updateMany({ where: { id: { in: [...moved] } }, data: { orderId: place.orderId } });
    for (const row of touched) {
      if (row.optional !== row.wasOptional) await prisma.shoppingItem.update({ where: { id: row.id }, data: { optional: row.optional } });
      for (const share of row.shares) {
        if (!share.changed) continue;
        if (share.id) await prisma.shoppingItemSource.update({ where: { id: share.id }, data: { needed: toDecimal(share.needed) } });
        else share.id = (await prisma.shoppingItemSource.create({ data: { itemId: row.id, sheetId: share.sheetId, label: share.label, needed: toDecimal(share.needed), position: share.position } })).id;
      }
    }
    const toBuy = await itemsToBuy([place.holderId]);
    const result: SheetsAdded = { added: 0, covered: 0 };
    for (const row of touched)
      for (const share of row.shares) {
        if (!share.sheetId || !sheetIds.includes(share.sheetId)) continue;
        if (share.needed && share.id && toBuy.get(row.id)?.shares.get(share.id) === 0) result.covered += 1;
        else result.added += 1;
      }
    return result;
  });
}

/**
 * Adds a sheet (times a multiplier) to a shopping list or an order (`addPartsToList`; an order of a list: on its list
 * and into the order): its items, the sheets it contains unfolded, summed with those of its holder not bought yet; a
 * product followed in stock brings only what the stock lacks.
 * @param {ItemTarget} target Shopping list or order.
 * @param {string} sheetId Sheet.
 * @param {number} multiplier Times.
 * @returns {Promise<SheetsAdded>} Parts added, and those covered by the stock.
 */
export async function addSheetToShoppingList(target: ItemTarget, sheetId: string, multiplier: number): Promise<SheetsAdded> {
  const place = await editablePlace(target);
  await assertSheetsUsable([sheetId]);
  const times = parseInput(newSheetMultiplierSchema, multiplier);
  return addPartsToList(place, (await partsOf([{ sheetId, multiplier: times }])).map(fitForShopping), [sheetId]);
}

/** Most sheets a new shopping list is made of. */
const NEW_LIST_SHEETS_MAX = 50;

/** Message refusing sheets on a new list whose tasks are all closed (it would be closed with them). */
export const CLOSED_TASKS_SHEETS_MESSAGE = 'Les tâches choisies sont toutes fermées : la liste d’achats serait clôturée, les listes ne peuvent pas y être ajoutées.';

/**
 * Creates a shopping list (`createList`): empty, with the missing products, and / or with sheets, each
 * once, added together as `addSheetToShoppingList` adds one (summed by product, or by label and unit; a product
 * followed in stock brings only what the stock lacks, the sheets sharing its stock), in the order given; all of it in
 * one transaction (all written or none). The sheets are checked before anything is written: 50 at most, each existing
 * and not archived; refused when the tasks chosen are all closed (the list would be closed with them).
 * @param {{ label: string, taskIds: string[], missing: boolean, sheetIds: string[] }} input List, whether it takes the missing products, sheets.
 * @returns {Promise<{ list: ShoppingList } & SheetsAdded>} List, and the parts of its sheets added and covered by the stock.
 */
export async function createListFrom({ sheetIds, ...input }: { label: string; taskIds: string[]; missing: boolean; sheetIds: string[] }): Promise<{ list: ShoppingList } & SheetsAdded> {
  if (new Set(sheetIds).size > NEW_LIST_SHEETS_MAX) throw fieldError('sheetIds', `${NEW_LIST_SHEETS_MAX} listes au plus.`);
  const sheets = await activeIds(prisma.sheet, sheetIds, 'Liste', { field: 'sheetIds' });
  if (sheets.length && tasksClosed(await prisma.task.findMany({ where: { id: { in: input.taskIds } }, select: { closedAt: true } }))) throw fieldError('taskIds', CLOSED_TASKS_SHEETS_MESSAGE);
  return inTransaction(async () => {
    const list = await createList(input);
    if (!sheets.length) return { list, added: 0, covered: 0 };
    const parts = (await partsOf(sheets.map((sheetId) => ({ sheetId, multiplier: 1 })))).map(fitForShopping);
    return { list, ...(await addPartsToList(listPlace(list.id), parts, sheets)) };
  });
}

/**
 * Takes a sheet out of a shopping list or an order: its share leaves their items (its row removed), those of the list
 * (in an order or not), or those of the order only; an item bought keeps what was bought (its share removed); an item
 * not bought yet it alone brought (nothing wanted by hand) is removed (an item with comments stays, without quantity).
 * Taken out of an order of a list, its share goes back to the list from each item of the order not bought yet
 * (`partBackToList`): the need stays on the list, out of the order. What the others are to buy is read from what is
 * left (`itemsToBuy`). Under the lock of the holder (`LOCKS.shoppingListItems`), as the sheets added.
 * @param {ItemTarget} target Shopping list or order.
 * @param {string} sheetId Sheet.
 * @returns {Promise<void>}
 */
export async function removeSheetFromShoppingList(target: ItemTarget, sheetId: string): Promise<void> {
  const place = await editablePlace(target);
  await inTransaction(async () => {
    await lockListItems(prisma, place.holderId);
    const items = await prisma.shoppingItem.findMany({
      where: { ...(place.orderId ? { orderId: place.orderId } : holderItems(place.holderId)), sources: { some: { sheetId } } },
      include: { ...withPeople, sources: { select: { id: true, sheetId: true, needed: true, position: true } }, _count: { select: { comments: true } } },
      orderBy: BY_POSITION_ONLY,
    });
    // Out of an order of a list: the items of the list not bought yet in no order, which take back what leaves it.
    const back = place.orderId && place.listId ? { listId: place.listId, free: await freeItemsOf(place.listId), position: await nextPositionIn('shoppingItem', holderItems(place.listId)) } : null;
    for (const item of items) {
      const rest = item.sources.filter((source) => source.sheetId !== sheetId);
      const alone = !item.purchasedAt && !rest.length && !fromDecimal(item.wanted);
      if (back && !item.purchasedAt) await partBackToList(item, sheetId, alone, back);
      // An item with comments stays (without quantity).
      else if (alone && !item._count.comments) await prisma.shoppingItem.delete({ where: { id: item.id } });
      else await prisma.shoppingItemSource.deleteMany({ where: { itemId: item.id, sheetId } });
    }
  });
}

/** A source of an item as `partBackToList` moves it: its row, its sheet, what it asks for, its place. */
interface MovedSource {
  id: string;
  sheetId: string | null;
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
  listId: string;
  free: Map<string, FreeItem>;
  position: number;
}

/**
 * Items of a list not bought yet in no order, by product (or label and unit, `productKey`): the last of each, as a sheet
 * added sums its part with the last of them. In the transaction of the caller, under the lock of the list.
 * @param {string} listId List.
 * @returns {Promise<Map<string, FreeItem>>} Items by key.
 */
async function freeItemsOf(listId: string): Promise<Map<string, FreeItem>> {
  const rows = await prisma.shoppingItem.findMany({
    where: { listId, orderId: null, purchasedAt: null },
    select: { id: true, productId: true, label: true, unitId: true, sources: { select: { id: true, sheetId: true, needed: true, position: true } } },
    orderBy: BY_POSITION_ONLY,
  });
  return new Map(rows.map((row) => [productKey(row), { id: row.id, sources: row.sources }]));
}

/**
 * The share of a sheet taken out of an order of a list, from an item of the order not bought yet: it goes back to the
 * list, in no order, whether the item wants something else or not. It joins the item of its product (or label and
 * unit) not bought yet in no order on the list (added to the share of the same sheet, or a source after the others),
 * else a new item in no order (the fields of the item, nothing wanted by hand); an item it alone brought, without
 * comments and without such an item, simply leaves the order (and its delivery). The item of the order keeps its other
 * wants; with nothing left, it is deleted, unless it has comments (it stays in the order, with nothing). The items in
 * no order kept up to date for the next parts. In the transaction of the caller, under the lock of the list.
 * @param {ShoppingItem & WithPeople & { sources: MovedSource[], _count: { comments: number } }} item Item of the order.
 * @param {string} sheetId Sheet taken out.
 * @param {boolean} alone The sheet alone brought it (nothing else wanted).
 * @param {BackToList} back Items of the list in no order, the next place there.
 * @returns {Promise<void>}
 */
async function partBackToList(item: ShoppingItem & WithPeople & { sources: MovedSource[]; _count: { comments: number } }, sheetId: string, alone: boolean, back: BackToList): Promise<void> {
  const key = productKey(item);
  const into = back.free.get(key);
  const share = item.sources.find((source) => source.sheetId === sheetId);
  if (!share) return;
  if (!into && alone && !item._count.comments) {
    await prisma.shoppingItem.update({ where: { id: item.id }, data: { orderId: null, ...OUT_OF_DELIVERY } });
    back.free.set(key, { id: item.id, sources: item.sources });
    return;
  }
  if (into) {
    const own = into.sources.find((source) => source.sheetId === sheetId);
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
    const created = await prisma.shoppingItem.create({ data: { ...copyOf(item, item.productId, back.position, null), ...listPlace(back.listId), optional: item.optional } });
    back.position += 1;
    await prisma.shoppingItemSource.update({ where: { id: share.id }, data: { itemId: created.id } });
    back.free.set(key, { id: created.id, sources: [share] });
  }
  if (alone && !item._count.comments) await prisma.shoppingItem.delete({ where: { id: item.id } });
}

// Sheets of routines, events and tasks ---------------------------------------------------------------------------------

/** Ids of what may own sheets (one of them is set). */
type OwnerIds = { routineId?: string | null; eventId?: string | null; taskId?: string | null };

/** Where clause of what owns sheets: a routine, an event or a task. */
export type OwnerScope = { routineId: string } | { eventId: string } | { taskId: string };

/**
 * Where clause of what owns sheets: a routine, an event or a task, exactly one.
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
 * Checks that what owns sheets exists.
 * @param {OwnerScope} scope Owner.
 * @returns {Promise<void>}
 */
async function assertOwner(scope: OwnerScope): Promise<void> {
  if ('routineId' in scope) await assertExists(prisma.routine, scope.routineId, 'Routine');
  else if ('eventId' in scope) await assertExists(prisma.calendarEvent, scope.eventId, 'Évènement');
  else await assertExists(prisma.task, scope.taskId, 'Tâche');
}

/**
 * Checks that what owns sheets exists and is not archived (its sheets and checklists are read only with it).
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
 * Items of the sheets of an owner times their multipliers, the archived sheets left out.
 * @param {OwnerScope} scope Owner.
 * @returns {Promise<SheetPart[] | null>} Parts, or null when it has no sheets.
 */
async function sheetPartsOf(scope: OwnerScope): Promise<SheetPart[] | null> {
  const links = await prisma.sheetLink.findMany({ where: { ...scope, sheet: { archivedAt: null } }, orderBy: BY_POSITION_ONLY });
  return links.length ? partsOf(links.map((link) => ({ sheetId: link.sheetId, multiplier: fromDecimal(link.multiplier) }))) : null;
}

/**
 * Sets the sheets of a routine, an event or a task (its checklists made later follow them; those made stay). A
 * multiplier new or changed is 0,25 at least; one stored smaller stays valid while its sheet keeps it unchanged.
 * @param {OwnerIds} owner Owner.
 * @param {SheetLinkInput[]} links Sheets and multipliers, in order.
 * @returns {Promise<void>}
 */
export async function setSheetLinks(owner: OwnerIds, links: SheetLinkInput[]): Promise<void> {
  const where = ownerScope(owner);
  await assertOwnerActive(where);
  const data = parseInput(z.array(sheetLinkSchema).max(50, '50 listes au plus.'), links);
  const ids = [...new Set(data.map((link) => link.sheetId))];
  await assertAllExist(prisma.sheet, ids, 'Liste');
  // An archived sheet linked already stays; it is not added anew.
  const linked = await prisma.sheetLink.findMany({ where, select: { sheetId: true, multiplier: true } });
  await assertSheetsUsable(ids.filter((id) => !linked.some((link) => link.sheetId === id)));
  const kept = (link: SheetLinkInput) => linked.some((stored) => stored.sheetId === link.sheetId && fromDecimal(stored.multiplier) === link.multiplier);
  const small = data.findIndex((link) => link.multiplier < SHEET_MULTIPLIER_MIN && !kept(link));
  if (small >= 0) throw fieldError(`links.${small}.multiplier`, SHEET_MULTIPLIER_MIN_MESSAGE);
  await prisma.$transaction([
    prisma.sheetLink.deleteMany({ where }),
    prisma.sheetLink.createMany({ data: data.map((link, position) => ({ ...where, sheetId: link.sheetId, multiplier: toDecimal(link.multiplier), position })) }),
  ]);
}

/**
 * Sheets of an event, as a new event made of it keeps them (the series a change of the event splits it into): same
 * sheets, multipliers and order; the checklists made stay with their occurrences.
 * @param {string} eventId Event.
 * @param {Pick<typeof prisma, 'sheetLink'> | Prisma.TransactionClient} [client] Client or transaction. Optional. Default = the scoped client.
 * @returns {Promise<{ create: { sheetId: string, multiplier: Prisma.Decimal, position: number }[] }>} Relation of the new event.
 */
export async function copiedEventSheetLinks(
  eventId: string,
  client: Pick<typeof prisma, 'sheetLink'> | Prisma.TransactionClient = prisma,
): Promise<{ create: { sheetId: string; multiplier: Prisma.Decimal; position: number }[] }> {
  const links = await client.sheetLink.findMany({ where: { eventId }, orderBy: BY_POSITION_ONLY, select: { sheetId: true, multiplier: true, position: true } });
  return { create: links };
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
 * @param {SheetOwner} owner Owner.
 * @returns {Promise<Date | null>} Occurrence.
 */
async function checklistDay(owner: SheetOwner): Promise<Date | null> {
  if ('routineId' in owner) return parseOptionalDay(owner.occurrenceDate);
  if (!('eventId' in owner)) return null;
  const event = await prisma.calendarEvent.findUnique({ where: { id: owner.eventId }, select: { recurrence: true } });
  return parseOptionalDay(event?.recurrence ? owner.occurrenceDate : null);
}

/**
 * Where clause of the checklist of an owner on its occurrence (`checklistDay`).
 * @param {SheetOwner} owner Owner.
 * @param {Date | null} occurrence Its occurrence.
 * @returns {Prisma.ChecklistWhereInput} Where clause.
 */
const listWhere = (owner: SheetOwner, occurrence: Date | null): Prisma.ChecklistWhereInput => ({ ...ownerScope(owner), ...('taskId' in owner ? {} : { occurrenceDate: occurrence }) });

/**
 * Items of sheets summed into rows of a checklist (same product, or same label and unit, make one row), with their
 * sources.
 * @param {SheetPart[]} parts Parts.
 * @returns {object[]} Rows.
 */
function summedRows(parts: SheetPart[]) {
  const rows = new Map<
    string,
    { productId: string | null; label: string; categoryId: string | null; quantity: number | null; unitId: string | null; note: string | null; consumable: boolean; sources: SheetSource[] }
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
 * Checklist of a routine or an event occurrence, or of a task: the one made already, else made now of its sheets
 * (none without sheets).
 * @param {SheetOwner} owner Owner.
 * @returns {Promise<Checklist | null>} Checklist.
 */
export async function checklist(owner: SheetOwner): Promise<Checklist | null> {
  const occurrence = await checklistDay(owner);
  const existing = await prisma.checklist.findFirst({ where: listWhere(owner, occurrence) });
  if (existing) return existing;
  const ownerOnly = ownerScope(owner);
  await assertOwner(ownerOnly);
  // The archived sheets do not fill checklists anymore.
  const parts = await sheetPartsOf(ownerOnly);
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
 * Makes a checklist again from the sheets of its owner (ticks and changes lost; what its ticked items took out of the
 * stock given back).
 * @param {string} id Checklist.
 * @returns {Promise<Checklist>} Checklist.
 */
export async function resetChecklist(id: string): Promise<Checklist> {
  const list = await findOrNotFound(prisma.checklist, id, 'Liste à cocher');
  await assertChecklistsOpen({ id });
  const parts = (await sheetPartsOf(ownerScope(list))) ?? [];
  return prisma.$transaction(async (tx) => {
    // What its ticked items took out of the stock is given back.
    await releaseChecklistStock(tx, (await tx.checklistItem.findMany({ where: { listId: id }, select: { id: true } })).map((item) => item.id));
    await tx.checklistItem.deleteMany({ where: { listId: id } });
    return tx.checklist.update({ where: { id }, data: { items: { create: summedRows(parts) } } });
  });
}

/**
 * Adds a sheet (times a multiplier) to a checklist, summed with its items.
 * @param {string} id Checklist.
 * @param {string} sheetId Sheet.
 * @param {number} multiplier Times.
 * @returns {Promise<void>}
 */
export async function addSheetToChecklist(id: string, sheetId: string, multiplier: number): Promise<void> {
  await assertExists(prisma.checklist, id, 'Liste à cocher');
  await assertChecklistsOpen({ id });
  await assertSheetsUsable([sheetId]);
  const parts = await partsOf([{ sheetId, multiplier: parseInput(newSheetMultiplierSchema, multiplier) }]);
  await prisma.$transaction(async (tx) => {
    const items = await tx.checklistItem.findMany({ where: { listId: id }, include: WITH_SOURCES });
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
              listId: id,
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
function findListItem(id: string): Promise<ChecklistItem> {
  return findOrNotFound(prisma.checklistItem, id, 'Élément');
}

/**
 * Adds an item of its own to a checklist, last.
 * @param {string} listId Checklist.
 * @param {SheetItemInput} input Item.
 * @returns {Promise<ChecklistItem>} Item.
 */
export async function addChecklistItem(listId: string, input: SheetItemInput): Promise<ChecklistItem> {
  await assertExists(prisma.checklist, listId, 'Liste à cocher');
  await assertChecklistsOpen({ id: listId });
  const data = parseInput(checklistItemSchema, input);
  await assertProducts([data]);
  const position = await nextPositionIn('checklistItem', { listId });
  return prisma.checklistItem.create({ data: { ...itemFields(data), listId, position } });
}

/**
 * Changes some fields of an item of a checklist (`undefined`: unchanged), checked as the whole item; only what the
 * fields given refer to is checked again, and only those fields are written. Ticked, the stock follows a change of its
 * product, quantity or « consommable ».
 * @param {string} id Item.
 * @param {Partial<SheetItemInput>} changes Fields given.
 * @returns {Promise<ChecklistItem>} Item.
 */
export async function updateChecklistItem(id: string, changes: Partial<SheetItemInput>): Promise<ChecklistItem> {
  const current = await findListItem(id);
  await assertChecklistsOpen({ id: current.listId });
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
  await assertChecklistsOpen({ id: (await findListItem(id)).listId });
  await prisma.$transaction(async (tx) => {
    // What it took out of the stock is given back.
    await releaseChecklistStock(tx, [id]);
    await tx.checklistItem.delete({ where: { id } });
  });
}
