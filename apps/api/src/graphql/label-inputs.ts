import { modelDelegate } from '../services/core/delegate';
import type { InputObjectRef } from '@pothos/core';
import type PrismaTypes from '../generated/pothos-types';
import { prisma } from '../db';
import type { LabelService } from '../services/core/labels';
import { builder, type BuilderTypes } from './builder';
import { done } from './errors';
import { reloaded } from './reload';
import { unchecked } from './unchecked';
import { CONFIRM_LOSS_DESCRIPTION } from './occurrence-fields';

/** Label and color of an item of a simple list (a status, a category, a store…). */
export const LabelColorInput = builder.inputType('LabelColorInput', {
  description: 'Label and color of an item of a simple list.',
  fields: (t) => ({ label: t.string({ required: true }), color: t.string({ required: true }) }),
});

/** Changes of the label and color of an item of a simple list (omitted fields unchanged). */
export const LabelColorPatch = builder.inputType('LabelColorPatch', {
  description: 'Changes of an item of a simple list (omitted fields unchanged).',
  fields: (t) => ({ label: t.string(), color: t.string() }),
});

/** Label of an item of a simple list without color (a unit of quantity). */
export const LabelInput = builder.inputType('LabelInput', {
  description: 'Label of an item of a simple list without color.',
  fields: (t) => ({ label: t.string({ required: true }) }),
});

/** Change of the label of an item of a simple list without color (omitted: unchanged). */
export const LabelPatch = builder.inputType('LabelPatch', {
  description: 'Changes of an item of a simple list without color (omitted fields unchanged).',
  fields: (t) => ({ label: t.string() }),
});

/** Changes of an item of a settings tree (a place of the stock): omitted fields unchanged. */
export const TreeItemPatch = builder.inputType('TreeItemPatch', {
  description: 'Changes of an item of a settings tree (omitted fields unchanged; a null parent: the top level; a null color: the one of its parent).',
  fields: (t) => ({ label: t.string(), color: t.string(), parentId: t.id() }),
});

/** Prisma model of an item of a simple list: an id, a label, a manual position and its archive date. */
type ListModel = {
  [Name in keyof PrismaTypes]: PrismaTypes[Name]['Shape'] extends { id: string; label: string; position: number; archivedAt: Date | null } ? Name : never;
}[keyof PrismaTypes];

/** Prisma model of an item of a simple list with a required color. */
type LabelModel = {
  [Name in ListModel]: PrismaTypes[Name]['Shape'] extends { color: string } ? Name : never;
}[ListModel];

/** Field builder of the GraphQL object of a Prisma model. */
type ObjectFields<Model extends keyof PrismaTypes> = PothosSchemaTypes.PrismaObjectFieldBuilder<BuilderTypes, PrismaTypes[Model]>;

/** Description of the `archived` field of every archivable type. */
// eslint-disable-next-line no-restricted-syntax -- the description itself.
export const ARCHIVED_DESCRIPTION = 'Archived: hidden by default, read only.';

/** Description of the `draft` field of every element that can be a draft. */
export const DRAFT_DESCRIPTION = 'Draft: prepared, counting nowhere yet; checked as an active one; never archived (made active first).';

/** Description of the `draft` argument of the creations of the elements that can be drafts. */
export const NEW_DRAFT_DESCRIPTION = 'Created as a draft, checked as an active one. Default: active.';

/** Description of the `draftByCascade` argument of the undos of a task or a routine (given back under its parent). */
export const UNDONE_DRAFT_BY_CASCADE_DESCRIPTION = 'Undo only: it was a draft along with the parent it is given back under, and is so again when both still are drafts. Default: as it is.';

/**
 * Defines the GraphQL object of a model with fields typed against another model of the same kind (labels, tree items).
 * @param {keyof PrismaTypes} name Prisma model (and GraphQL type) name.
 * @param {string | undefined} description Description of the type.
 * @param {(t: never) => object} fields Fields, typed with a model of the kind.
 * @returns {void}
 */
function modelObject<Model extends keyof PrismaTypes>(name: keyof PrismaTypes, description: string | undefined, fields: (t: ObjectFields<Model>) => object): void {
  builder.prismaObject(name as Model, unchecked({ ...(description === undefined ? {} : { description }), fields }));
}

/**
 * Defines the GraphQL object of an item of a simple list, exposing its id, label, color (a list with one), position
 * and whether it is archived.
 * @param {ListModel} name Prisma model (and GraphQL type) name.
 * @param {{ description?: string; colorDescription?: string; withColor?: false }} [options] Descriptions of the type
 * and of its color; `withColor: false` for a list without color (required then). Optional.
 * @returns {void}
 */
export function labelObject(name: LabelModel, options?: { description?: string; colorDescription?: string }): void;
export function labelObject(name: ListModel, options: { description?: string; withColor: false }): void;
export function labelObject(name: ListModel, options: { description?: string; colorDescription?: string; withColor?: false } = {}): void {
  const { description, colorDescription, withColor = true } = options;
  // Every ListModel has the exposed fields (the color: every LabelModel), so typing the fields with one of them checks the others too.
  modelObject(name, description, (t: ObjectFields<'TaskPriority'>) => ({
    id: t.exposeID('id'),
    label: t.exposeString('label'),
    ...(withColor && { color: t.exposeString('color', colorDescription === undefined ? {} : { description: colorDescription }) }),
    position: t.exposeInt('position'),
    archived: t.boolean({ description: ARCHIVED_DESCRIPTION, resolve: (item) => item.archivedAt !== null }),
  }));
}

/** Prisma model of an item of a settings tree: an id, a label, an optional color, a parent and a manual position. */
type TreeItemModel = {
  [Name in keyof PrismaTypes]: PrismaTypes[Name]['Shape'] extends { id: string; label: string; color: string | null; parentId: string | null; position: number } ? Name : never;
}[keyof PrismaTypes];

/**
 * Defines the GraphQL object of an item of a settings tree, exposing its id, label, color, parent and position.
 * @param {TreeItemModel} name Prisma model (and GraphQL type) name.
 * @param {{ description?: string, positionDescription?: string }} [options] Descriptions of the type and of its position. Optional.
 * @returns {void}
 */
export function treeItemObject(name: TreeItemModel, options: { description?: string; positionDescription?: string } = {}): void {
  const { description, positionDescription } = options;
  // Every TreeItemModel has the exposed fields, so typing the fields with one of them checks the others too.
  modelObject(name, description, (t: ObjectFields<'StockLocation'>) => ({
    id: t.exposeID('id'),
    label: t.exposeString('label'),
    color: t.exposeString('color', { nullable: true }),
    parentId: t.exposeID('parentId', { nullable: true }),
    position: t.exposeInt('position', positionDescription === undefined ? {} : { description: positionDescription }),
  }));
}

/** Inputs of the mutations of a list of label and color items: all fields to create, the changed ones to update. */
// eslint-disable-next-line no-restricted-syntax -- LABEL_COLOR_INPUTS itself.
export const LABEL_COLOR_INPUTS = { create: LabelColorInput, update: LabelColorPatch };

/** Inputs of the mutations of a list without color: its label to create, its label to change. */
export const LABEL_INPUTS = { create: LabelInput, update: LabelPatch };

/** Input type of the create or update mutation of a simple list (`LabelColorInput`, `TaskLabelInput`, `ScheduleTypeInput`…). */
type LabelInputRef = InputObjectRef<BuilderTypes, object>;

/**
 * Defines the create, update and delete mutations of a simple list (`createTaskStatus`, `updateTaskStatus`,
 * `deleteTaskStatus`…), the saved item reloaded with the fields the query asks for.
 * @param {ListModel} name Prisma model (and GraphQL type) name, also the suffix of the mutations.
 * @param {LabelService<{ id: string }>} service Label service of the model.
 * @param {{ create: LabelInputRef, update: LabelInputRef }} [inputs] Input types of the create and update mutations (`LABEL_INPUTS`: a list without color). Optional. Default = `LABEL_COLOR_INPUTS`.
 * @param {Partial<Record<'create' | 'update' | 'delete', string>>} [descriptions] Descriptions of the mutations (what follows them). Optional.
 * @param {(id: string, confirmLoss: boolean) => Promise<void>} [remove] Deletion of its own, whose loss is confirmed
 * (argument `confirmLoss` of the deletion). Optional. Default = the service's.
 * @param {(id: string, input: object, confirmLoss: boolean) => Promise<{ id: string }>} [update] Change of its own, whose
 * loss is confirmed (argument `confirmLoss` of the change). Optional. Default = the service's.
 * @returns {void}
 */
export function labelMutations(
  name: ListModel,
  service: LabelService<{ id: string }>,
  inputs: { create: LabelInputRef; update: LabelInputRef } = LABEL_COLOR_INPUTS,
  descriptions: Partial<Record<'create' | 'update' | 'delete', string>> = {},
  remove?: (id: string, confirmLoss: boolean) => Promise<void>,
  update?: (id: string, input: object, confirmLoss: boolean) => Promise<{ id: string }>,
): void {
  // Every ListModel is an object of the schema, so typing the calls with one of them is enough.
  const type = name as 'TaskPriority';
  const model = modelDelegate<typeof prisma.taskPriority>(name.charAt(0).toLowerCase() + name.slice(1));

  builder.mutationFields((t) => ({
    [`create${name}`]: t.prismaField({
      type,
      ...(descriptions.create === undefined ? {} : { description: descriptions.create }),
      args: { input: t.arg({ type: inputs.create as typeof LabelColorInput, required: true }) },
      resolve: async (query, _root, { input }) => reloaded(model, query, service.create(input)),
    }),
    [`update${name}`]: t.prismaField({
      type,
      ...(descriptions.update === undefined ? {} : { description: descriptions.update }),
      args: {
        id: t.arg.id({ required: true }),
        input: t.arg({ type: inputs.update as typeof LabelColorPatch, required: true }),
        ...(update && { confirmLoss: t.arg.boolean({ description: CONFIRM_LOSS_DESCRIPTION }) }),
      },
      resolve: async (query, _root, args) =>
        reloaded(model, query, update ? update(args.id, args.input, (args as { confirmLoss?: boolean | null }).confirmLoss ?? false) : service.update(args.id, args.input)),
    }),
    [`delete${name}`]: t.boolean({
      ...(descriptions.delete === undefined ? {} : { description: descriptions.delete }),
      args: { id: t.arg.id({ required: true }), ...(remove && { confirmLoss: t.arg.boolean({ description: CONFIRM_LOSS_DESCRIPTION }) }) },
      resolve: (_root, args) => done(remove ? remove(args.id, (args as { confirmLoss?: boolean | null }).confirmLoss ?? false) : service.remove(args.id)),
    }),
  }));
}
