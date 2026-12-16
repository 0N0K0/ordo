import { CATEGORY_USAGE_FIELD_LIST, CATEGORY_USAGES } from '@ordo/shared';
import { prisma } from '../../db';
import * as categories from '../../services/categories/categories';
import { mergeCategories } from '../../services/categories/merge';
import { usableWhere } from '../../services/categories/usable';
import { BY_POSITION } from '../../services/core/ordering';
import { builder } from '../builder';
import { done } from '../errors';
import { ARCHIVED_DESCRIPTION } from '../label-inputs';
import { patchOf } from '../patch-input';
import { reloaded } from '../reload';

/** Fields of the usages, in the order of the usages. */
const USAGE_FIELDS = CATEGORY_USAGE_FIELD_LIST;

const CategoryUsageEnum = builder.enumType('CategoryUsage', {
  description: 'What a category may be used for (« Utilisable pour »).',
  values: CATEGORY_USAGES,
});

/** GraphQL type of a category (read by the lists of categories of other types). */
export const CategoryRef = builder.prismaObject('Category', {
  description: 'Category of the items of the workspace (events, tasks, routines, projects, lists, treasury, shopping), in one tree.',
  fields: (t) => ({
    id: t.exposeID('id'),
    label: t.exposeString('label'),
    color: t.exposeString('color', { nullable: true, description: 'Hex color (none: the one of its parent).' }),
    parentId: t.exposeID('parentId', { nullable: true }),
    position: t.exposeInt('position', { description: 'Manual order among its siblings.' }),
    archived: t.boolean({ description: ARCHIVED_DESCRIPTION, resolve: (category) => category.archivedAt !== null }),
    forEvents: t.exposeBoolean('forEvents', { description: 'Usable for the events.' }),
    forTasks: t.exposeBoolean('forTasks', { description: 'Usable for the tasks.' }),
    forRoutines: t.exposeBoolean('forRoutines', { description: 'Usable for the routines.' }),
    forProjects: t.exposeBoolean('forProjects', { description: 'Usable for the projects.' }),
    forLists: t.exposeBoolean('forLists', { description: 'Usable for the lists.' }),
    forTreasury: t.exposeBoolean('forTreasury', { description: 'Usable for the treasury (entries, lines, budgets, invoicing settings).' }),
    forShopping: t.exposeBoolean('forShopping', { description: 'Usable for the shopping (products, items of shopping lists, of lists and of checklists).' }),
  }),
});

const CategoryInput = builder.inputType('CategoryInput', {
  description: 'A category: usable for the usages checked (a sub-category: those of its parent at most).',
  fields: (t) => ({
    label: t.string({ required: true }),
    color: t.string({ description: 'None: the one of its parent.' }),
    parentId: t.id({ description: 'None: the top level.' }),
    ...Object.fromEntries(USAGE_FIELDS.map((field) => [field, t.boolean()])),
  }),
});

const CategoryPatch = builder.inputType('CategoryPatch', {
  description:
    'Changes of a category (omitted fields unchanged; a null color: none, the one of its parent; a null parent: the top level). A usage unchecked is unchecked on its sub-categories; under another parent, it keeps only the usages its parent has.',
  fields: (t) => ({
    label: t.string(),
    color: t.string(),
    parentId: t.id(),
    ...Object.fromEntries(USAGE_FIELDS.map((field) => [field, t.boolean()])),
  }),
});

const CategoryUsesRef = builder.objectRef<categories.CategoryUses>('CategoryUses').implement({
  description: 'What uses a category: what its deletion takes from each feature, and its sub-categories that go up a level.',
  fields: (t) => ({
    events: t.exposeInt('events'),
    tasks: t.exposeInt('tasks'),
    routines: t.exposeInt('routines'),
    projects: t.exposeInt('projects'),
    lists: t.exposeInt('lists'),
    treasuryEntries: t.exposeInt('treasuryEntries'),
    treasuryLines: t.exposeInt('treasuryLines'),
    treasuryBudgets: t.exposeInt('treasuryBudgets', { description: 'Budgets having it, those it is the only category of included.' }),
    budgetsDeleted: t.exposeInt('budgetsDeleted', { description: 'Budgets it is the only category of: deleted with it.' }),
    invoiceSettings: t.exposeInt('invoiceSettings', { description: 'Invoicing settings (payments of invoices, refunds of credit notes) having it.' }),
    products: t.exposeInt('products'),
    shoppingItems: t.exposeInt('shoppingItems', { description: 'Items of shopping lists, of lists and of checklists.' }),
    subCategories: t.exposeInt('subCategories', { description: 'Its sub-categories: they go up a level.' }),
  }),
});

builder.queryFields((t) => ({
  categoryUses: t.field({
    type: CategoryUsesRef,
    description: 'What uses a category, counted when its deletion is asked.',
    args: { id: t.arg.id({ required: true }) },
    resolve: (_root, { id }) => categories.categoryUses(id),
  }),
  categories: t.prismaField({
    type: ['Category'],
    description: 'Categories of the workspace (archived ones included), in their order; with `usage`, those usable for it.',
    args: { usage: t.arg({ type: CategoryUsageEnum }) },
    resolve: (query, _root, { usage }) => prisma.category.findMany({ ...query, ...(usage && { where: usableWhere(usage) }), orderBy: BY_POSITION }),
  }),
}));

builder.mutationFields((t) => ({
  createCategory: t.prismaField({
    type: 'Category',
    description:
      'Creates a category, last among its siblings. Created for a usage: a category of the same label at the same level, not usable for it yet, becomes usable for it instead (given back, all else kept); refused when archived.',
    args: { input: t.arg({ type: CategoryInput, required: true }), usage: t.arg({ type: CategoryUsageEnum, description: 'Usage it is created for (the settings of a feature, a select of its items). Optional.' }) },
    resolve: (query, _root, { input, usage }) => {
      const usages = Object.fromEntries(USAGE_FIELDS.map((field) => [field, (input as Record<string, unknown>)[field] === true]));
      return reloaded(prisma.category, query, categories.createCategory({ label: input.label, color: input.color ?? null, parentId: input.parentId ?? null, ...usages }, usage ?? undefined));
    },
  }),
  updateCategory: t.prismaField({
    type: 'Category',
    description: 'Changes some fields of a category, checked as the whole category.',
    args: { id: t.arg.id({ required: true }), input: t.arg({ type: CategoryPatch, required: true }) },
    resolve: (query, _root, { id, input }) => reloaded(prisma.category, query, categories.updateCategory(id, patchOf(input as Record<string, unknown>, ['color', 'parentId']))),
  }),
  restoreCategoryUsage: t.boolean({
    description: 'Gives a usage back to categories that just lost it (the undo of a usage unchecked), parents first, archived ones too; refused when the parent of one of them, not listed, no longer has it.',
    args: { usage: t.arg({ type: CategoryUsageEnum, required: true }), ids: t.arg.idList({ required: true }) },
    resolve: (_root, { usage, ids }) => done(categories.restoreCategoryUsage(usage, ids.map(String))),
  }),
  moveCategory: t.boolean({
    description: 'Moves a category under another one (parentId), or to the top level (parentId null), at an index among its siblings (last without); it keeps only the usages of its new parent.',
    args: { id: t.arg.id({ required: true }), parentId: t.arg.id(), index: t.arg.int() },
    resolve: (_root, { id, parentId, index }) => done(categories.moveCategory(id, parentId === undefined ? undefined : (parentId ?? null), index)),
  }),
  deleteCategory: t.boolean({
    description: 'Deletes a category: its sub-categories go up a level (refused when one has the label of a category already there), its items lose it (a budget it was the only category of is deleted).',
    args: { id: t.arg.id({ required: true }) },
    resolve: (_root, { id }) => done(categories.deleteCategory(id)),
  }),
  mergeCategories: t.prismaField({
    type: 'Category',
    description:
      'Merges a category (fromId, deleted) into another (intoId, given back): the kept one becomes usable for what either was (within what its parent allows), takes its sub-categories (one of the label of one of its own merged into it in turn), its items, budgets and values of the app (each once).',
    args: { fromId: t.arg.id({ required: true }), intoId: t.arg.id({ required: true }) },
    resolve: (query, _root, { fromId, intoId }) => reloaded(prisma.category, query, mergeCategories(fromId, intoId)),
  }),
}));
