import { CATEGORY_USAGE_FIELDS, CATEGORY_USAGES, type CategoryUsageField } from '@ordo/shared';
import { prisma } from '../../db';
import * as categories from '../../services/categories/categories';
import { usableWhere } from '../../services/categories/usable';
import { BY_POSITION } from '../../services/core/ordering';
import { builder } from '../builder';
import { done } from '../errors';
import { ARCHIVED_DESCRIPTION } from '../label-inputs';
import { patchOf } from '../patch-input';
import { reloaded } from '../reload';

/** Fields of the usages, in the order of the usages. */
const USAGE_FIELDS: readonly CategoryUsageField[] = CATEGORY_USAGES.map((usage) => CATEGORY_USAGE_FIELDS[usage]);

const CategoryUsageEnum = builder.enumType('CategoryUsage', {
  description: 'What a category may be used for (« Utilisable pour »).',
  values: CATEGORY_USAGES,
});

builder.prismaObject('Category', {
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

builder.queryFields((t) => ({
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
    description: 'Creates a category, last among its siblings.',
    args: { input: t.arg({ type: CategoryInput, required: true }) },
    resolve: (query, _root, { input }) => {
      const usages = Object.fromEntries(USAGE_FIELDS.map((field) => [field, (input as Record<string, unknown>)[field] === true]));
      return reloaded(prisma.category, query, categories.createCategory({ label: input.label, color: input.color ?? null, parentId: input.parentId ?? null, ...usages }));
    },
  }),
  updateCategory: t.prismaField({
    type: 'Category',
    description: 'Changes some fields of a category, checked as the whole category.',
    args: { id: t.arg.id({ required: true }), input: t.arg({ type: CategoryPatch, required: true }) },
    resolve: (query, _root, { id, input }) => reloaded(prisma.category, query, categories.updateCategory(id, patchOf(input as Record<string, unknown>, ['color', 'parentId']))),
  }),
  moveCategory: t.boolean({
    description: 'Moves a category under another one (parentId), or to the top level (parentId null), at an index among its siblings (last without); it keeps only the usages of its new parent.',
    args: { id: t.arg.id({ required: true }), parentId: t.arg.id(), index: t.arg.int() },
    resolve: (_root, { id, parentId, index }) => done(categories.moveCategory(id, parentId === undefined ? undefined : (parentId ?? null), index)),
  }),
  deleteCategory: t.boolean({
    description: 'Deletes a category: its sub-categories go up a level, its items lose it (a budget it was the only category of is deleted).',
    args: { id: t.arg.id({ required: true }) },
    resolve: (_root, { id }) => done(categories.deleteCategory(id)),
  }),
}));
