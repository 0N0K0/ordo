import { iconUrl } from '../../services/core/icons';
import { clientError, done } from '../errors';
import type { ListSource } from '@ordo/shared';
import { prisma } from '../../db';
import * as lists from '../../services/shopping/lists';
import * as stock from '../../services/shopping/stock';
import { readSources, SOURCES_ORDER } from '../../services/shopping/list-parts';
import { NEW_DRAFT_DESCRIPTION } from '../label-inputs';
import { builder, type BuilderTypes } from '../builder';
import { relationIds } from '../relation-fields';
import { fromDecimal } from '../../services/core/decimal';
import { productIdsPatch, productInput, productInputFields, purchaseInput, purchaseInputFields } from '../product-inputs';
import { reloaded, reloadedAll } from '../reload';
import { itemTarget } from '../item-target';
import { patchOf } from '../patch-input';
import { BY_POSITION, BY_POSITION_ONLY } from '../../services/core/ordering';

/** Share of a list in an item of a list. */
export const ListSourceRef = builder.objectRef<ListSource & { id: string; needed: number | null }>('ListSource').implement({
  description: 'Share of a list in an item of a shopping list or of a checklist.',
  fields: (t) => ({
    id: t.exposeID('id'),
    listId: t.exposeID('listId', { nullable: true, description: 'List added (none once it is deleted).' }),
    label: t.exposeString('label', { description: 'Label of the list when it was added.' }),
    quantity: t.exposeFloat('quantity', { nullable: true, description: 'Quantity it brings to an item of a checklist (none on a shopping list: see `needed`).' }),
    needed: t.exposeFloat('needed', { nullable: true, description: 'What the list asks for, before the stock (shopping list; none in a checklist).' }),
  }),
});

/** What an item of a list and an item of a checklist have in common. */
interface ItemShape {
  productId: string | null;
  label: string;
  categoryId: string | null;
  quantity: Parameters<typeof fromDecimal>[0];
  note: string | null;
}

/**
 * Fields of an item of a list or of a checklist: its product (or label of its own), category, quantity, unit and note.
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

builder.prismaObject('ListItem', {
  description: 'Item of a list: a product of the workspace, a label of its own, or another list times a multiplier.',
  fields: (t) => ({
    id: t.exposeID('id'),
    ...itemFields(t as unknown as Parameters<typeof itemFields>[0]),
    label: t.string({
      description: 'Its own label, the name of its product when it was chosen, or the name of the list it contains.',
      select: { label: true, childList: { select: { label: true } } },
      resolve: (item) => item.label ?? item.childList?.label ?? '',
    }),
    childListId: t.exposeID('childListId', { nullable: true, description: 'List it contains (its items unfolded wherever the list is used).' }),
    multiplier: t.float({ nullable: true, description: 'Times the list it contains is taken.', select: { multiplier: true }, resolve: (item) => fromDecimal(item.multiplier) }),
    unitId: t.exposeID('unitId', { nullable: true }),
    unit: t.string({ nullable: true, description: 'Label of its unit (none: no unit).', select: { unit: { select: { label: true } } }, resolve: (item) => item.unit?.label ?? null }),
    consumable: t.exposeBoolean('consumable', { description: 'Used up when the list is used (taken from the stock).' }),
    storeId: t.exposeID('storeId', { nullable: true }),
    url: t.exposeString('url', { nullable: true }),
    perishable: t.exposeBoolean('perishable'),
    storageId: t.exposeID('storageId', { nullable: true }),
    optional: t.exposeBoolean('optional', { description: 'Not needed: bought if possible.' }),
    memberIds: t.idList(relationIds('members', { key: 'contributorId' })),
    relationIds: t.idList(relationIds('relations', { key: 'relationId' })),
    position: t.exposeInt('position'),
  }),
});

export const ListRef = builder.prismaObject('List', {
  description: 'List: products and items used together (a recipe, a suitcase…), added to shopping lists or made a checklist of.',
  fields: (t) => ({
    id: t.exposeID('id'),
    label: t.exposeString('label'),
    color: t.exposeString('color', { nullable: true, description: 'Color of its avatar (none: gray).' }),
    iconUrl: t.string({ nullable: true, description: 'Image shown as its avatar (none: its initials on its color).', select: { iconId: true }, resolve: (list) => iconUrl(list.iconId) }),
    note: t.exposeString('note', { nullable: true }),
    portions: t.exposeInt('portions', { nullable: true, description: 'Portions it is made for (none: no portions).' }),
    projectId: t.exposeID('projectId', { nullable: true }),
    categoryIds: t.idList(relationIds('categories', { key: 'categoryId' })),
    position: t.exposeInt('position'),
    createdAt: t.expose('createdAt', { type: 'DateTime' }),
    updatedAt: t.expose('updatedAt', { type: 'DateTime' }),
    items: t.relation('items', { query: { orderBy: BY_POSITION } }),
    usedBy: t.int({ description: 'Routines, events and tasks it is attached to.', select: { _count: { select: { links: true } } }, resolve: (list) => list._count.links }),
    containedBy: t.int({ description: 'Lines of other lists that contain it.', select: { _count: { select: { containedIn: true } } }, resolve: (list) => list._count.containedIn }),
  }),
});

builder.prismaObject('ListLink', {
  description: 'List of a routine, an event or a task, times a multiplier.',
  fields: (t) => ({
    id: t.exposeID('id'),
    listId: t.exposeID('listId'),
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
    checklistId: t.exposeID('checklistId'),
    ...itemFields(t as unknown as Parameters<typeof itemFields>[0]),
    unitId: t.exposeID('unitId', { nullable: true }),
    unit: t.string({ nullable: true, description: 'Label of its unit (none: no unit).', select: { unit: { select: { label: true } } }, resolve: (item) => item.unit?.label ?? null }),
    sources: t.field({ type: [ListSourceRef], select: { sources: SOURCES_ORDER }, resolve: (item) => readSources(item.sources) }),
    consumable: t.exposeBoolean('consumable', { description: 'Taken from the stock when ticked.' }),
    checkedAt: t.expose('checkedAt', { type: 'DateTime', nullable: true }),
    position: t.exposeInt('position'),
  }),
});

builder.prismaObject('Checklist', {
  description: 'Checklist made of the lists of a routine or an event (one per occurrence) or of a task.',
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

const ListItemInputRef = builder.inputType('ListItemInput', {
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

const ListItemPatchRef = builder.inputType('ListItemPatch', {
  description: 'Changes of an item of a list or of a checklist (omitted fields unchanged; a null optional field: none).',
  fields: (t) => ({
    productId: t.id(),
    label: t.string(),
    ...productInputFields(t, { people: false, perishable: false }),
    ...purchaseInputFields(t),
    consumable: t.boolean(),
    optional: t.boolean(),
  }),
});

/** Fields of an item of a list or of a checklist a null empties (the others: unchanged), in its patch. */
const ITEM_EMPTIED = ['productId', 'categoryId', 'quantity', 'unitId', 'note', 'storeId', 'url', 'storageId'] as const;

/**
 * Item patch as the services read it: a null optional field emptied, an empty id none.
 * @param {typeof ListItemPatchRef.$inferInput} input GraphQL input.
 * @returns {Partial<import('@ordo/shared').ListItemInput>} Changes.
 */
const itemPatch = (input: typeof ListItemPatchRef.$inferInput) => {
  const changes = productIdsPatch(patchOf(input, ITEM_EMPTIED));
  return { ...changes, ...(changes.productId !== undefined && { productId: changes.productId || null }) };
};

const ListInputRef = builder.inputType('ListInput', {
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
 * List input as the service reads it.
 * @param {typeof ListInputRef.$inferInput} input Input.
 * @returns {import('@ordo/shared').ListInput} List.
 */
const listInput = (input: typeof ListInputRef.$inferInput) => ({
  label: input.label,
  color: input.color || null,
  icon: input.icon ?? null,
  note: input.note ?? null,
  portions: input.portions ?? null,
  projectId: input.projectId || null,
  categoryIds: input.categoryIds,
});

const ListPatchRef = builder.inputType('ListPatch', {
  description: 'Changes of a list (omitted fields unchanged; a null color, note, portions or project: none).',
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

const ListLinkInputRef = builder.inputType('ListLinkInput', {
  fields: (t) => ({ listId: t.id({ required: true }), multiplier: t.float({ required: true }) }),
});

/**
 * Item input as the service reads it.
 * @param {typeof ListItemInputRef.$inferInput} input Input.
 * @returns {import('@ordo/shared').ListItemInput} Item.
 */
const itemInput = (input: typeof ListItemInputRef.$inferInput) => ({
  id: input.id || null,
  productId: input.productId || null,
  label: input.label,
  ...productInput(input),
  ...purchaseInput(input),
  consumable: input.consumable ?? true,
  optional: input.optional ?? false,
});

/** Refusal of a request about lists of no owner. */
const OWNER_REQUIRED = 'Une routine, un évènement ou une tâche.';

/**
 * Owner of a checklist from the arguments: a routine or an event with its occurrence, or a task.
 * @param {{ routineId?: string | null, eventId?: string | null, taskId?: string | null, occurrenceDate?: string | null }} args Arguments.
 * @returns {lists.ListOwner} Owner.
 */
function ownerOf(args: { routineId?: string | null; eventId?: string | null; taskId?: string | null; occurrenceDate?: string | null }): lists.ListOwner {
  if (args.taskId) return { taskId: args.taskId };
  if (!args.occurrenceDate) throw clientError('BAD_USER_INPUT', 'Date de l’occurrence requise.');
  if (args.routineId) return { routineId: args.routineId, occurrenceDate: args.occurrenceDate };
  if (args.eventId) return { eventId: args.eventId, occurrenceDate: args.occurrenceDate };
  throw clientError('BAD_USER_INPUT', OWNER_REQUIRED);
}

/** What using a list took from the stock. */
const ListUseRef = builder.objectRef<{ taken: number; short: string[] }>('ListUse').implement({
  fields: (t) => ({
    taken: t.exposeInt('taken', { description: 'Items taken from the stock.' }),
    short: t.exposeStringList('short', { description: 'Items short of stock (what there was was taken).' }),
  }),
});

/** What adding lists to a shopping list did. */
export const ListsAddedRef = builder.objectRef<lists.ListsAdded>('ListsAdded').implement({
  fields: (t) => ({
    added: t.exposeInt('added', { description: 'Shares of the lists added that add something to buy (or have no quantity).' }),
    covered: t.exposeInt('covered', { description: 'Shares of the lists added that the stock covers (they add 0).' }),
  }),
});

builder.queryFields((t) => ({
  list: t.prismaField({
    type: 'List',
    nullable: true,
    args: { id: t.arg.id({ required: true }) },
    resolve: (query, _root, { id }) => prisma.list.findUnique({ ...query, where: { id: id } }),
  }),
  lists: t.prismaField({
    type: ['List'],
    description: 'Lists, in their order: all, or those of a project.',
    args: { projectId: t.arg.id() },
    resolve: (query, _root, { projectId }) => prisma.list.findMany({ ...query, where: projectId ? { projectId: projectId } : {}, orderBy: BY_POSITION }),
  }),
  listLinks: t.prismaField({
    type: ['ListLink'],
    description: 'Lists of a routine, an event or a task, in their order.',
    args: { routineId: t.arg.id(), eventId: t.arg.id(), taskId: t.arg.id() },
    resolve: (query, _root, args) => prisma.listLink.findMany({ ...query, where: lists.ownerScope(args), orderBy: BY_POSITION_ONLY }),
  }),
  checklist: t.prismaField({
    type: 'Checklist',
    nullable: true,
    description: 'Checklist of a routine or an event occurrence, or of a task: made of its lists the first time it is asked (none without lists).',
    args: { routineId: t.arg.id(), eventId: t.arg.id(), taskId: t.arg.id(), occurrenceDate: t.arg({ type: 'Date' }) },
    resolve: async (query, _root, args) => {
      const checklist = await lists.checklist(ownerOf({ ...args, occurrenceDate: args.occurrenceDate ?? null }));
      return checklist ? reloaded(prisma.checklist, query, checklist) : null;
    },
  }),
}));

builder.mutationFields((t) => ({
  createList: t.prismaField({
    type: 'List',
    description: 'Creates a list; gives it back as saved.',
    args: { input: t.arg({ type: ListInputRef, required: true }), draft: t.arg.boolean({ description: NEW_DRAFT_DESCRIPTION }) },
    resolve: (query, _root, { input, draft }) => reloaded(prisma.list, query, lists.createList(listInput(input), draft ?? false)),
  }),
  updateList: t.prismaField({
    type: 'List',
    description: 'Changes some fields of a list, checked as the whole list; gives it back as saved.',
    args: { id: t.arg.id({ required: true }), input: t.arg({ type: ListPatchRef, required: true }) },
    resolve: (query, _root, { id, input }) => {
      const changes = patchOf(input, ['color', 'note', 'portions', 'projectId']);
      return reloaded(
        prisma.list,
        query,
        lists.updateList(id, {
          ...changes,
          ...(changes.color !== undefined && { color: changes.color || null }),
          ...(changes.projectId !== undefined && { projectId: changes.projectId || null }),
        }),
      );
    },
  }),
  addListItem: t.prismaField({
    type: 'ListItem',
    description: 'Adds an item to a list; gives it back as saved.',
    args: { listId: t.arg.id({ required: true }), input: t.arg({ type: ListItemInputRef, required: true }) },
    resolve: (query, _root, { listId, input }) => reloaded(prisma.listItem, query, lists.addListItem(listId, itemInput(input))),
  }),
  addListProducts: t.prismaField({
    type: ['ListItem'],
    description: 'Adds products of the workspace to a list; gives the items added as saved, in their order.',
    args: { listId: t.arg.id({ required: true }), productIds: t.arg.idList({ required: true }) },
    resolve: (query, _root, { listId, productIds }) => reloadedAll(prisma.listItem, query, lists.addListProducts(listId, productIds)),
  }),
  addListChild: t.prismaField({
    type: 'ListItem',
    description: 'Puts a list inside a list, times a multiplier (a loop is refused); gives it back as saved.',
    args: { listId: t.arg.id({ required: true }), childListId: t.arg.id({ required: true }), multiplier: t.arg.float({ required: true }) },
    resolve: (query, _root, { listId, childListId, multiplier }) => reloaded(prisma.listItem, query, lists.addListChild(listId, { childListId, multiplier })),
  }),
  setListChildMultiplier: t.boolean({
    description: 'Changes how many times a line of a list takes the list it contains.',
    args: { id: t.arg.id({ required: true }), multiplier: t.arg.float({ required: true }) },
    resolve: (_root, { id, multiplier }) => done(lists.setListChildMultiplier(id, multiplier)),
  }),
  updateListItem: t.prismaField({
    type: 'ListItem',
    description: 'Changes some fields of an item of a list, checked as the whole item; gives it back as saved.',
    args: { id: t.arg.id({ required: true }), input: t.arg({ type: ListItemPatchRef, required: true }) },
    resolve: (query, _root, { id, input }) => reloaded(prisma.listItem, query, lists.updateListItem(id, itemPatch(input))),
  }),
  deleteListItems: t.boolean({
    args: { ids: t.arg.idList({ required: true }) },
    resolve: (_root, { ids }) => done(lists.deleteListItems(ids)),
  }),
  useList: t.field({
    type: ListUseRef,
    description: 'Uses a list (times a multiplier): its items used up that are products are taken from the stock.',
    args: { id: t.arg.id({ required: true }), multiplier: t.arg.float({ required: true }) },
    resolve: (_root, { id, multiplier }) => stock.useList(id, multiplier),
  }),
  duplicateList: t.prismaField({
    type: 'List',
    description: 'Copies a list; gives the copy back as saved.',
    args: { id: t.arg.id({ required: true }) },
    resolve: (query, _root, { id }) => reloaded(prisma.list, query, lists.duplicateList(id)),
  }),
  deleteList: t.boolean({
    args: { id: t.arg.id({ required: true }) },
    resolve: (_root, { id }) => done(lists.deleteList(id)),
  }),
  addListToShoppingList: t.field({
    type: ListsAddedRef,
    description:
      'Adds a list (times a multiplier) to a shopping list or an order (one of them; an order of a list: on its list and into the order), summed with their items; a product followed in stock brings only what the stock lacks.',
    args: { shoppingListId: t.arg.id(), orderId: t.arg.id(), listId: t.arg.id({ required: true }), multiplier: t.arg.float({ required: true }) },
    resolve: (_root, { shoppingListId, orderId, listId, multiplier }) => lists.addListToShoppingList(itemTarget(shoppingListId, orderId), listId, multiplier),
  }),
  removeListFromShoppingList: t.boolean({
    description: 'Takes a list out of a shopping list (all its items) or out of an order (its items only; one of them).',
    args: { shoppingListId: t.arg.id(), orderId: t.arg.id(), listId: t.arg.id({ required: true }) },
    resolve: (_root, { shoppingListId, orderId, listId }) => done(lists.removeListFromShoppingList(itemTarget(shoppingListId, orderId), listId)),
  }),
  setListLinks: t.boolean({
    description: 'Sets the lists of a routine, an event or a task (one of them).',
    args: { routineId: t.arg.id(), eventId: t.arg.id(), taskId: t.arg.id(), links: t.arg({ type: [ListLinkInputRef], required: true }) },
    resolve: (_root, { routineId, eventId, taskId, links }) =>
      done(
        lists.setListLinks(
          { routineId: routineId || null, eventId: eventId || null, taskId: taskId || null },
          links.map((link) => ({ listId: link.listId, multiplier: link.multiplier })),
        ),
      ),
  }),
  resetChecklist: t.prismaField({
    type: 'Checklist',
    description: 'Makes a checklist again from the lists of its owner (ticks and changes lost); gives it back as saved.',
    args: { id: t.arg.id({ required: true }) },
    resolve: (query, _root, { id }) => reloaded(prisma.checklist, query, lists.resetChecklist(id)),
  }),
  addListToChecklist: t.boolean({
    args: { id: t.arg.id({ required: true }), listId: t.arg.id({ required: true }), multiplier: t.arg.float({ required: true }) },
    resolve: (_root, { id, listId, multiplier }) => done(lists.addListToChecklist(id, listId, multiplier)),
  }),
  addChecklistItem: t.prismaField({
    type: 'ChecklistItem',
    description: 'Adds an item to a checklist; gives it back as saved.',
    args: { checklistId: t.arg.id({ required: true }), input: t.arg({ type: ListItemInputRef, required: true }) },
    resolve: (query, _root, { checklistId, input }) => reloaded(prisma.checklistItem, query, lists.addChecklistItem(checklistId, itemInput(input))),
  }),
  updateChecklistItem: t.prismaField({
    type: 'ChecklistItem',
    description: 'Changes some fields of an item of a checklist, checked as the whole item; ticked, the stock follows; gives it back as saved.',
    args: { id: t.arg.id({ required: true }), input: t.arg({ type: ListItemPatchRef, required: true }) },
    resolve: (query, _root, { id, input }) => reloaded(prisma.checklistItem, query, lists.updateChecklistItem(id, itemPatch(input))),
  }),
  setChecklistItemsChecked: t.boolean({
    args: { ids: t.arg.idList({ required: true }), checked: t.arg.boolean({ required: true }) },
    resolve: (_root, { ids, checked }) => done(lists.setChecklistItemsChecked(ids, checked)),
  }),
  deleteChecklistItem: t.boolean({
    args: { id: t.arg.id({ required: true }) },
    resolve: (_root, { id }) => done(lists.deleteChecklistItem(id)),
  }),
}));

