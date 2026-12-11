import { iconUrl } from '../../services/core/icons';
import { clientError, done } from '../errors';
import type { SheetSource } from '@ordo/shared';
import { prisma } from '../../db';
import * as sheets from '../../services/shopping/sheets';
import * as stock from '../../services/shopping/stock';
import { readSources, SOURCES_ORDER } from '../../services/shopping/sheet-parts';
import { builder, type BuilderTypes } from '../builder';
import { relationIds } from '../relation-fields';
import { labelMutations, labelObject } from '../label-inputs';
import { fromDecimal } from '../../services/core/decimal';
import { productIdsPatch, productInput, productInputFields, purchaseInput, purchaseInputFields } from '../product-inputs';
import { reloaded } from '../reload';
import { itemTarget } from '../item-target';
import { patchOf } from '../patch-input';
import { BY_POSITION, BY_POSITION_ONLY } from '../../services/core/ordering';

/** Share of a sheet in an item of a list. */
export const SheetSourceRef = builder.objectRef<SheetSource & { id: string; needed: number | null }>('SheetSource').implement({
  description: 'Share of a sheet in an item of a shopping list or of a checklist.',
  fields: (t) => ({
    id: t.exposeID('id'),
    sheetId: t.exposeID('sheetId', { nullable: true, description: 'Sheet added (none once it is deleted).' }),
    label: t.exposeString('label', { description: 'Label of the sheet when it was added.' }),
    quantity: t.exposeFloat('quantity', { nullable: true, description: 'Quantity it brings to an item of a checklist (none on a shopping list: see `needed`).' }),
    needed: t.exposeFloat('needed', { nullable: true, description: 'What the sheet asks for, before the stock (shopping list; none in a checklist).' }),
  }),
});

/** What an item of a sheet and an item of a checklist have in common. */
interface ItemShape {
  productId: string | null;
  label: string;
  categoryId: string | null;
  quantity: Parameters<typeof fromDecimal>[0];
  note: string | null;
}

/**
 * Fields of an item of a sheet or of a checklist: its product (or label of its own), category, quantity, unit and note.
 * @param {PothosSchemaTypes.FieldBuilder<BuilderTypes, ItemShape, 'PrismaObject'>} t Field builder.
 * @returns {object} Fields.
 */
const itemFields = (t: PothosSchemaTypes.FieldBuilder<BuilderTypes, ItemShape, 'PrismaObject'>) => ({
  productId: t.exposeID('productId', { nullable: true }),
  label: t.exposeString('label'),
  categoryId: t.exposeID('categoryId', { nullable: true }),
  quantity: t.float({ nullable: true, resolve: (item) => fromDecimal(item.quantity) }),
  note: t.exposeString('note', { nullable: true }),
});

builder.prismaObject('SheetItem', {
  description: 'Item of a sheet: a product of the workspace, a label of its own, or another sheet times a multiplier.',
  fields: (t) => ({
    id: t.exposeID('id'),
    ...itemFields(t as unknown as Parameters<typeof itemFields>[0]),
    label: t.string({
      description: 'Its own label, the name of its product when it was chosen, or the name of the sheet it contains.',
      select: { label: true, childSheet: { select: { label: true } } },
      resolve: (item) => item.label ?? item.childSheet?.label ?? '',
    }),
    childSheetId: t.exposeID('childSheetId', { nullable: true, description: 'Sheet it contains (its items unfolded wherever the sheet is used).' }),
    multiplier: t.float({ nullable: true, description: 'Times the sheet it contains is taken.', select: { multiplier: true }, resolve: (item) => fromDecimal(item.multiplier) }),
    unitId: t.exposeID('unitId', { nullable: true }),
    unit: t.string({ nullable: true, description: 'Label of its unit (none: no unit).', select: { unit: { select: { label: true } } }, resolve: (item) => item.unit?.label ?? null }),
    consumable: t.exposeBoolean('consumable', { description: 'Used up when the sheet is used (taken from the stock).' }),
    storeId: t.exposeID('storeId', { nullable: true }),
    url: t.exposeString('url', { nullable: true }),
    perishable: t.exposeBoolean('perishable'),
    storageId: t.exposeID('storageId', { nullable: true }),
    optional: t.exposeBoolean('optional', { description: 'Not needed: bought if possible.' }),
    memberIds: t.idList(relationIds('members')),
    relationIds: t.idList(relationIds('relations')),
    position: t.exposeInt('position'),
  }),
});

labelObject('SheetCategory', { description: 'Category of the sheets (flat, set in the settings).' });

builder.prismaObject('Sheet', {
  description: 'Sheet: products and items used together (a recipe, a suitcase…), added to shopping lists or made a checklist of.',
  fields: (t) => ({
    id: t.exposeID('id'),
    label: t.exposeString('label'),
    color: t.exposeString('color', { nullable: true, description: 'Color of its avatar (none: gray).' }),
    iconUrl: t.string({ nullable: true, description: 'Image shown as its avatar (none: its initials on its color).', select: { iconId: true }, resolve: (sheet) => iconUrl(sheet.iconId) }),
    note: t.exposeString('note', { nullable: true }),
    portions: t.exposeInt('portions', { nullable: true, description: 'Portions it is made for (none: no portions).' }),
    projectId: t.exposeID('projectId', { nullable: true }),
    categoryIds: t.idList(relationIds('categories')),
    position: t.exposeInt('position'),
    createdAt: t.expose('createdAt', { type: 'DateTime' }),
    updatedAt: t.expose('updatedAt', { type: 'DateTime' }),
    items: t.relation('items', { query: { orderBy: BY_POSITION } }),
    usedBy: t.int({ description: 'Routines, events and tasks it is attached to.', select: { _count: { select: { links: true } } }, resolve: (sheet) => sheet._count.links }),
    containedBy: t.int({ description: 'Lines of other sheets that contain it.', select: { _count: { select: { containedIn: true } } }, resolve: (sheet) => sheet._count.containedIn }),
  }),
});

builder.prismaObject('SheetLink', {
  description: 'Sheet of a routine, an event or a task, times a multiplier.',
  fields: (t) => ({
    id: t.exposeID('id'),
    sheetId: t.exposeID('sheetId'),
    multiplier: t.float({ resolve: (link) => fromDecimal(link.multiplier) }),
    routineId: t.exposeID('routineId', { nullable: true }),
    eventId: t.exposeID('eventId', { nullable: true }),
    taskId: t.exposeID('taskId', { nullable: true }),
  }),
});

builder.prismaObject('ChecklistItem', {
  description: 'Item of a checklist, ticked when done.',
  fields: (t) => ({
    id: t.exposeID('id'),
    listId: t.exposeID('listId'),
    ...itemFields(t as unknown as Parameters<typeof itemFields>[0]),
    unitId: t.exposeID('unitId', { nullable: true }),
    unit: t.string({ nullable: true, description: 'Label of its unit (none: no unit).', select: { unit: { select: { label: true } } }, resolve: (item) => item.unit?.label ?? null }),
    sources: t.field({ type: [SheetSourceRef], select: { sources: SOURCES_ORDER }, resolve: (item) => readSources(item.sources) }),
    consumable: t.exposeBoolean('consumable', { description: 'Taken from the stock when ticked.' }),
    checkedAt: t.expose('checkedAt', { type: 'DateTime', nullable: true }),
    position: t.exposeInt('position'),
  }),
});

builder.prismaObject('Checklist', {
  description: 'Checklist made of the sheets of a routine or an event (one per occurrence) or of a task.',
  fields: (t) => ({
    id: t.exposeID('id'),
    routineId: t.exposeID('routineId', { nullable: true }),
    eventId: t.exposeID('eventId', { nullable: true }),
    taskId: t.exposeID('taskId', { nullable: true }),
    occurrenceDate: t.expose('occurrenceDate', { type: 'Date', nullable: true }),
    createdAt: t.expose('createdAt', { type: 'DateTime' }),
    items: t.relation('items', { query: { orderBy: BY_POSITION } }),
  }),
});

const SheetItemInputRef = builder.inputType('SheetItemInput', {
  fields: (t) => ({
    id: t.id(),
    productId: t.id(),
    label: t.string({ required: true }),
    ...productInputFields(t, { people: false, perishable: false }),
    ...purchaseInputFields(t),
    consumable: t.boolean(),
    optional: t.boolean(),
  }),
});

const SheetItemPatchRef = builder.inputType('SheetItemPatch', {
  description: 'Changes of an item of a sheet or of a checklist (omitted fields unchanged; a null optional field: none).',
  fields: (t) => ({
    productId: t.id(),
    label: t.string(),
    ...productInputFields(t, { people: false, perishable: false }),
    ...purchaseInputFields(t),
    consumable: t.boolean(),
    optional: t.boolean(),
  }),
});

/** Fields of an item of a sheet or of a checklist a null empties (the others: unchanged), in its patch. */
const ITEM_EMPTIED = ['productId', 'categoryId', 'quantity', 'unitId', 'note', 'storeId', 'url', 'storageId'] as const;

/**
 * Item patch as the services read it: a null optional field emptied, an empty id none.
 * @param {typeof SheetItemPatchRef.$inferInput} input GraphQL input.
 * @returns {Partial<import('@ordo/shared').SheetItemInput>} Changes.
 */
const itemPatch = (input: typeof SheetItemPatchRef.$inferInput) => {
  const changes = productIdsPatch(patchOf(input, ITEM_EMPTIED));
  return { ...changes, ...(changes.productId !== undefined && { productId: changes.productId || null }) };
};

const SheetInputRef = builder.inputType('SheetInput', {
  fields: (t) => ({
    label: t.string({ required: true }),
    color: t.string(),
    icon: t.field({ type: 'File' }),
    note: t.string(),
    portions: t.int(),
    projectId: t.id(),
    categoryIds: t.idList({ required: true }),
  }),
});

/**
 * Sheet input as the service reads it.
 * @param {typeof SheetInputRef.$inferInput} input Input.
 * @returns {import('@ordo/shared').SheetInput} Sheet.
 */
const sheetInput = (input: typeof SheetInputRef.$inferInput) => ({
  label: input.label,
  color: input.color || null,
  icon: input.icon ?? null,
  note: input.note ?? null,
  portions: input.portions ?? null,
  projectId: input.projectId || null,
  categoryIds: input.categoryIds,
});

const SheetPatchRef = builder.inputType('SheetPatch', {
  description: 'Changes of a sheet (omitted fields unchanged; a null color, note, portions or project: none).',
  fields: (t) => ({
    label: t.string(),
    color: t.string(),
    icon: t.field({ type: 'File', description: 'Replaces the current image.' }),
    removeIcon: t.boolean(),
    note: t.string(),
    portions: t.int(),
    projectId: t.id(),
    categoryIds: t.idList(),
  }),
});

const SheetLinkInputRef = builder.inputType('SheetLinkInput', {
  fields: (t) => ({ sheetId: t.id({ required: true }), multiplier: t.float({ required: true }) }),
});

/**
 * Item input as the service reads it.
 * @param {typeof SheetItemInputRef.$inferInput} input Input.
 * @returns {import('@ordo/shared').SheetItemInput} Item.
 */
const itemInput = (input: typeof SheetItemInputRef.$inferInput) => ({
  id: input.id || null,
  productId: input.productId || null,
  label: input.label,
  ...productInput(input),
  ...purchaseInput(input),
  consumable: input.consumable ?? true,
  optional: input.optional ?? false,
});

/** Refusal of a request about sheets of no owner. */
const OWNER_REQUIRED = 'Une routine, un évènement ou une tâche.';

/**
 * Owner of a checklist from the arguments: a routine or an event with its occurrence, or a task.
 * @param {{ routineId?: string | null, eventId?: string | null, taskId?: string | null, occurrenceDate?: string | null }} args Arguments.
 * @returns {sheets.SheetOwner} Owner.
 */
function ownerOf(args: { routineId?: string | null; eventId?: string | null; taskId?: string | null; occurrenceDate?: string | null }): sheets.SheetOwner {
  if (args.taskId) return { taskId: args.taskId };
  if (!args.occurrenceDate) throw clientError('BAD_USER_INPUT', 'Date de l’occurrence requise.');
  if (args.routineId) return { routineId: args.routineId, occurrenceDate: args.occurrenceDate };
  if (args.eventId) return { eventId: args.eventId, occurrenceDate: args.occurrenceDate };
  throw clientError('BAD_USER_INPUT', OWNER_REQUIRED);
}

/** What using a sheet took from the stock. */
const SheetUseRef = builder.objectRef<{ taken: number; short: string[] }>('SheetUse').implement({
  fields: (t) => ({
    taken: t.exposeInt('taken', { description: 'Items taken from the stock.' }),
    short: t.exposeStringList('short', { description: 'Items short of stock (what there was was taken).' }),
  }),
});

/** What adding sheets to a shopping list did. */
export const SheetsAddedRef = builder.objectRef<sheets.SheetsAdded>('SheetsAdded').implement({
  fields: (t) => ({
    added: t.exposeInt('added', { description: 'Shares of the sheets added that add something to buy (or have no quantity).' }),
    covered: t.exposeInt('covered', { description: 'Shares of the sheets added that the stock covers (they add 0).' }),
  }),
});

builder.queryFields((t) => ({
  sheetCategories: t.prismaField({
    type: ['SheetCategory'],
    description: 'Categories of the sheets, in their order.',
    resolve: (query) => prisma.sheetCategory.findMany({ ...query, orderBy: BY_POSITION }),
  }),
  sheet: t.prismaField({
    type: 'Sheet',
    nullable: true,
    args: { id: t.arg.id({ required: true }) },
    resolve: (query, _root, { id }) => prisma.sheet.findUnique({ ...query, where: { id: id } }),
  }),
  sheets: t.prismaField({
    type: ['Sheet'],
    description: 'Sheets, in their order: all, or those of a project.',
    args: { projectId: t.arg.id() },
    resolve: (query, _root, { projectId }) => prisma.sheet.findMany({ ...query, where: projectId ? { projectId: projectId } : {}, orderBy: BY_POSITION }),
  }),
  sheetLinks: t.prismaField({
    type: ['SheetLink'],
    description: 'Sheets of a routine, an event or a task, in their order.',
    args: { routineId: t.arg.id(), eventId: t.arg.id(), taskId: t.arg.id() },
    resolve: (query, _root, args) => prisma.sheetLink.findMany({ ...query, where: sheets.ownerScope(args), orderBy: BY_POSITION_ONLY }),
  }),
  checklist: t.prismaField({
    type: 'Checklist',
    nullable: true,
    description: 'Checklist of a routine or an event occurrence, or of a task: made of its sheets the first time it is asked (none without sheets).',
    args: { routineId: t.arg.id(), eventId: t.arg.id(), taskId: t.arg.id(), occurrenceDate: t.arg({ type: 'Date' }) },
    resolve: async (query, _root, args) => {
      const list = await sheets.checklist(ownerOf({ ...args, occurrenceDate: args.occurrenceDate ?? null }));
      return list ? reloaded(prisma.checklist, query, list) : null;
    },
  }),
}));

builder.mutationFields((t) => ({
  createSheet: t.id({
    args: { input: t.arg({ type: SheetInputRef, required: true }) },
    resolve: async (_root, { input }) => (await sheets.createSheet(sheetInput(input))).id,
  }),
  updateSheet: t.prismaField({
    type: 'Sheet',
    description: 'Changes some fields of a sheet, checked as the whole sheet; gives it back as saved.',
    args: { id: t.arg.id({ required: true }), input: t.arg({ type: SheetPatchRef, required: true }) },
    resolve: (query, _root, { id, input }) => {
      const changes = patchOf(input, ['color', 'note', 'portions', 'projectId']);
      return reloaded(
        prisma.sheet,
        query,
        sheets.updateSheet(id, {
          ...changes,
          ...(changes.color !== undefined && { color: changes.color || null }),
          ...(changes.projectId !== undefined && { projectId: changes.projectId || null }),
        }),
      );
    },
  }),
  addSheetItem: t.id({
    args: { sheetId: t.arg.id({ required: true }), input: t.arg({ type: SheetItemInputRef, required: true }) },
    resolve: async (_root, { sheetId, input }) => (await sheets.addSheetItem(sheetId, itemInput(input))).id,
  }),
  addSheetProducts: t.int({
    description: 'Adds products of the workspace to a sheet; returns the number added.',
    args: { sheetId: t.arg.id({ required: true }), productIds: t.arg.idList({ required: true }) },
    resolve: (_root, { sheetId, productIds }) => sheets.addSheetProducts(sheetId, productIds),
  }),
  addSheetChild: t.id({
    description: 'Puts a sheet inside a sheet, times a multiplier (a loop is refused).',
    args: { sheetId: t.arg.id({ required: true }), childSheetId: t.arg.id({ required: true }), multiplier: t.arg.float({ required: true }) },
    resolve: async (_root, { sheetId, childSheetId, multiplier }) => (await sheets.addSheetChild(sheetId, { childSheetId, multiplier })).id,
  }),
  setSheetChildMultiplier: t.boolean({
    description: 'Changes how many times a line of a sheet takes the sheet it contains.',
    args: { id: t.arg.id({ required: true }), multiplier: t.arg.float({ required: true }) },
    resolve: (_root, { id, multiplier }) => done(sheets.setSheetChildMultiplier(id, multiplier)),
  }),
  updateSheetItem: t.boolean({
    description: 'Changes some fields of an item of a sheet, checked as the whole item.',
    args: { id: t.arg.id({ required: true }), input: t.arg({ type: SheetItemPatchRef, required: true }) },
    resolve: (_root, { id, input }) => done(sheets.updateSheetItem(id, itemPatch(input))),
  }),
  deleteSheetItems: t.boolean({
    args: { ids: t.arg.idList({ required: true }) },
    resolve: (_root, { ids }) => done(sheets.deleteSheetItems(ids)),
  }),
  useSheet: t.field({
    type: SheetUseRef,
    description: 'Uses a sheet (times a multiplier): its items used up that are products are taken from the stock.',
    args: { id: t.arg.id({ required: true }), multiplier: t.arg.float({ required: true }) },
    resolve: (_root, { id, multiplier }) => stock.useSheet(id, multiplier),
  }),
  duplicateSheet: t.id({ args: { id: t.arg.id({ required: true }) }, resolve: async (_root, { id }) => (await sheets.duplicateSheet(id)).id }),
  deleteSheet: t.boolean({
    args: { id: t.arg.id({ required: true }) },
    resolve: (_root, { id }) => done(sheets.deleteSheet(id)),
  }),
  addSheetToShoppingList: t.field({
    type: SheetsAddedRef,
    description:
      'Adds a sheet (times a multiplier) to a shopping list or an order (one of them; an order of a list: on its list and into the order), summed with their items; a product followed in stock brings only what the stock lacks.',
    args: { listId: t.arg.id(), orderId: t.arg.id(), sheetId: t.arg.id({ required: true }), multiplier: t.arg.float({ required: true }) },
    resolve: (_root, { listId, orderId, sheetId, multiplier }) => sheets.addSheetToShoppingList(itemTarget(listId, orderId), sheetId, multiplier),
  }),
  removeSheetFromShoppingList: t.boolean({
    description: 'Takes a sheet out of a shopping list (all its items) or out of an order (its items only; one of them).',
    args: { listId: t.arg.id(), orderId: t.arg.id(), sheetId: t.arg.id({ required: true }) },
    resolve: (_root, { listId, orderId, sheetId }) => done(sheets.removeSheetFromShoppingList(itemTarget(listId, orderId), sheetId)),
  }),
  setSheetLinks: t.boolean({
    description: 'Sets the sheets of a routine, an event or a task (one of them).',
    args: { routineId: t.arg.id(), eventId: t.arg.id(), taskId: t.arg.id(), links: t.arg({ type: [SheetLinkInputRef], required: true }) },
    resolve: (_root, { routineId, eventId, taskId, links }) =>
      done(
        sheets.setSheetLinks(
          { routineId: routineId || null, eventId: eventId || null, taskId: taskId || null },
          links.map((link) => ({ sheetId: link.sheetId, multiplier: link.multiplier })),
        ),
      ),
  }),
  resetChecklist: t.boolean({
    description: 'Makes a checklist again from the sheets of its owner (ticks and changes lost).',
    args: { id: t.arg.id({ required: true }) },
    resolve: (_root, { id }) => done(sheets.resetChecklist(id)),
  }),
  addSheetToChecklist: t.boolean({
    args: { id: t.arg.id({ required: true }), sheetId: t.arg.id({ required: true }), multiplier: t.arg.float({ required: true }) },
    resolve: (_root, { id, sheetId, multiplier }) => done(sheets.addSheetToChecklist(id, sheetId, multiplier)),
  }),
  addChecklistItem: t.id({
    args: { listId: t.arg.id({ required: true }), input: t.arg({ type: SheetItemInputRef, required: true }) },
    resolve: async (_root, { listId, input }) => (await sheets.addChecklistItem(listId, itemInput(input))).id,
  }),
  updateChecklistItem: t.boolean({
    description: 'Changes some fields of an item of a checklist, checked as the whole item; ticked, the stock follows.',
    args: { id: t.arg.id({ required: true }), input: t.arg({ type: SheetItemPatchRef, required: true }) },
    resolve: (_root, { id, input }) => done(sheets.updateChecklistItem(id, itemPatch(input))),
  }),
  setChecklistItemsChecked: t.boolean({
    args: { ids: t.arg.idList({ required: true }), checked: t.arg.boolean({ required: true }) },
    resolve: (_root, { ids, checked }) => done(sheets.setChecklistItemsChecked(ids, checked)),
  }),
  deleteChecklistItem: t.boolean({
    args: { id: t.arg.id({ required: true }) },
    resolve: (_root, { id }) => done(sheets.deleteChecklistItem(id)),
  }),
}));

labelMutations('SheetCategory', sheets.sheetCategories);
