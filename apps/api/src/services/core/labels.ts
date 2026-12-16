import { labelFormSchema } from '@ordo/shared';
import { z } from 'zod';
import type { Prisma } from '../../generated/prisma/client';
import { inTransaction } from '../../db';
import { fieldError, parseInput, rethrowUnique } from '../../graphql/errors';
import { assertActive } from './archive';
import { deleteOrNotFound } from './lookup';
import { modelDelegate } from './delegate';
import { nextPositionIn } from './ordering';
import type { InsertableRows, SETTINGS_LISTS } from './settings-lists';

export interface Label {
  id: string;
  label: string;
  color: string;
  position: number;
}

/** Model of a list of items with a label, a color and a manual position (task statuses, stores, mail flags…). */
export type LabelModel = (typeof SETTINGS_LISTS)[keyof typeof SETTINGS_LISTS];

/** What the label tables are read with (each delegate of Prisma has these). */
interface LabelDelegate {
  findUnique(args: { where: { id: string }; select: { archivedAt: true } }): Promise<{ archivedAt: Date | null } | null>;
}

/**
 * Writes of the rows of a label table, given by the domain that owns them: create, change (`writeOne`) and delete one
 * row.
 */
export interface LabelRows<T> extends InsertableRows<T> {
  /** Deletes the row of this id (`deleteMany`): how many were deleted (0 or 1). */
  removeById(id: string): Prisma.PrismaPromise<{ count: number }>;
  /** Run once a row is deleted, in the same transaction: its id dropped from the saved filters (`forgetFilterValues`). Optional. */
  forget?(ids: readonly string[]): Promise<void>;
}

export interface LabelMessages {
  /** "Statut", "Priorité"… */
  notFound: string;
  /** "Un statut porte déjà ce libellé." */
  conflict: string;
}

export interface LabelOptions {
  /** Fields of an item. Optional. Default = a label and a required color. */
  schema?: z.ZodObject;
  /** Extra fields of the table (e.g. status category), all optional. Optional. */
  extraSchema?: z.ZodObject;
  /** Optional fields a null clears on an update (the others: null leaves them unchanged). Optional. Default = none. */
  clearable?: readonly string[];
  /** Values as stored, from those checked (a JSON column emptied: `Prisma.DbNull`). Optional. Default = as checked. */
  stored?: (data: Record<string, unknown>) => Record<string, unknown>;
}

/**
 * Refuses a label already taken, checked before writing (the database refuses one written at the same time): another
 * row of the workspace (among those of `where`) with this exact label is refused under `label`.
 * @param {string} model Table (`calendar`, `place`…).
 * @param {string} label Label wanted.
 * @param {{ message: string, exceptId?: string, where?: object }} options Message of the conflict, row changed (left out), rows compared. `exceptId` and `where` optional.
 * @returns {Promise<void>}
 */
export async function assertLabelFree(model: string, label: string, { message, exceptId, where = {} }: { message: string; exceptId?: string; where?: object }): Promise<void> {
  const rows = modelDelegate<{ count(args: { where: object }): Promise<number> }>(model);
  if (await rows.count({ where: { ...where, label, ...(exceptId && { id: { not: exceptId } }) } })) throw fieldError('label', message);
}

/**
 * The parsed fields of a change that were given (not undefined) in the input: what a partial schema adds itself
 * (defaults) is left out, so an omitted field stays unchanged.
 * @param {T} parsed Change, parsed.
 * @param {Record<string, unknown>} given Change as given.
 * @returns {Partial<T>} Fields given.
 */
function presentFields<T extends object>(parsed: T, given: Record<string, unknown>): Partial<T> {
  return Object.fromEntries(Object.entries(parsed).filter(([key]) => given[key] !== undefined)) as Partial<T>;
}

/**
 * CRUD of a list of items with a label and a color, in a manual order: a label taken is a CONFLICT (the tables have a
 * unique label), an archived item is not changed. The table is read here, its rows written by its domain (`rows`).
 * @param {LabelModel} model Table, read here.
 * @param {LabelRows<T>} rows Writes of its rows, given by its domain.
 * @param {LabelMessages} messages Error messages.
 * @param {LabelOptions} [options] Fields of an item and how they are stored. Optional. Default = a label and a required color.
 * @returns {object} Label service.
 */
export function createLabelService<T extends { id: string } = Label>(model: LabelModel, rows: LabelRows<T>, messages: LabelMessages, options: LabelOptions = {}) {
  const schema = (options.schema ?? labelFormSchema).extend(options.extraSchema?.shape ?? {});
  const patchSchema = schema.partial();

  /**
   * Delegate of the table, to read it (scoped to the current workspace, as every model).
   * @returns {LabelDelegate} Delegate.
   */
  const delegate = () => modelDelegate<LabelDelegate>(model);
  const { stored = (data: Record<string, unknown>) => data } = options;
  const clearable = new Set(options.clearable ?? []);

  return {
    /**
     * Creates an item at the end of the list.
     * @param {object} input Item, with the extra fields.
     * @returns {Promise<T>} Created item.
     */
    async create(input: object): Promise<T> {
      const data = stored(parseInput(schema, input));
      const position = await nextPositionIn(model);
      try {
        return await rows.insertOne({ ...data, position });
      } catch (error) {
        rethrowUnique(error, messages.conflict);
      }
    },

    /**
     * Updates an item (refused when it is archived); omitted or null fields are left unchanged, but a null clears a
     * clearable one.
     * @param {string} id Item id.
     * @param {object} input Changes, with the extra fields.
     * @returns {Promise<T>} Updated item.
     */
    async update(id: string, input: object): Promise<T> {
      await assertActive(delegate(), id, messages.notFound);
      // null means "unchanged" for these required fields, "none" for the clearable ones.
      const changes = Object.fromEntries(Object.entries(input).map(([key, value]) => [key, value ?? (clearable.has(key) ? null : undefined)]));
      // Only the fields given: zod 4 fills an omitted field with its default even in a partial schema, which would reset
      // it (the nature of a kind of éphémérides, set at its creation, turned back into créneaux on every change).
      const data = stored(presentFields(parseInput(patchSchema, changes), changes));
      try {
        return await rows.writeOne(id, data);
      } catch (error) {
        rethrowUnique(error, messages.conflict);
      }
    },

    /**
     * Deletes an item; what uses it loses it (the saved filters too, when its domain gives `forget`), in one transaction.
     * @param {string} id Item id.
     * @returns {Promise<void>}
     */
    async remove(id: string): Promise<void> {
      await inTransaction(async () => {
        await deleteOrNotFound(rows.removeById(id), messages.notFound);
        await rows.forget?.([id]);
      });
    },
  };
}

/** Service of a label table. */
export type LabelService<T extends { id: string } = Label> = ReturnType<typeof createLabelService<T>>;
