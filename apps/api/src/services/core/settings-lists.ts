import { modelDelegate } from './delegate';
import { colorSchema } from '@ordo/shared';
import { prisma } from '../../db';
import type { Prisma } from '../../generated/prisma/client';
import { fieldError, orNotFound } from '../../graphql/errors';
import { deleteOrphanIcons, resolveIconUpdate } from './icons';
import { atPosition } from './ordering';

/**
 * Settings lists sharing the same look (color, image, name) and manual order, by their kind: the Prisma model of each.
 * Places are a tree of their own (their order and parents), the other trees move with their own mutations.
 */
export const SETTINGS_LISTS = {
  PROJECT_STATUS: 'projectStatus',
  PROJECT_CATEGORY: 'projectCategory',
  TASK_STATUS: 'taskStatus',
  TASK_PRIORITY: 'taskPriority',
  TASK_TYPE: 'taskType',
  TASK_TAG: 'taskTag',
  DOCUMENT_STATUS: 'documentStatus',
  SHEET_CATEGORY: 'sheetCategory',
  SHOPPING_STORE: 'shoppingStore',
  SHOPPING_UNIT: 'shoppingUnit',
  SHOPPING_STORAGE: 'shoppingStorage',
  SHOPPING_BASE_LIST: 'shoppingBaseList',
  SHOPPING_CATEGORY: 'shoppingCategory',
  MAIL_LABEL: 'mailLabel',
  CALENDAR: 'calendar',
  CALENDAR_CATEGORY: 'calendarCategory',
  SCHEDULE_TYPE: 'scheduleType',
  TREASURY_ACCOUNT: 'treasuryAccount',
  TREASURY_PAYMENT_METHOD: 'treasuryPaymentMethod',
  TREASURY_COUNTERPARTY: 'treasuryCounterparty',
  TREASURY_CATEGORY: 'treasuryCategory',
  ROUTINE_CATEGORY: 'routineCategory',
  STOCK_LOCATION: 'stockLocation',
  SAVED_COUNTDOWN: 'savedCountdown',
  TASK_AUTOMATION: 'taskAutomation',
  PLACE: 'place',
} as const;

export type SettingsListKind = keyof typeof SETTINGS_LISTS;

/** Settings lists whose items have no color (their image or their initials alone). */
const WITHOUT_COLOR: ReadonlySet<SettingsListKind> = new Set(['SHOPPING_UNIT']);

/**
 * Write of the rows of a settings list, given by the domain that owns them: the change of one row (its look, its
 * position, its fields), `update` of that row by its id.
 */
export interface SettingsListRows<T = unknown> {
  /** Changes one row; gives it back. */
  writeOne(id: string, data: Record<string, unknown>): Prisma.PrismaPromise<T>;
}

/** Writes of the rows of a settings list that also creates its rows (labels, trees). */
export interface InsertableRows<T = unknown> extends SettingsListRows<T> {
  /** Creates one row (`create`), given back. */
  insertOne(data: Record<string, unknown>): Prisma.PrismaPromise<T>;
}

/** Writes of the rows of every settings list, each given by the domain of its rows. */
export type SettingsListWrites = Record<SettingsListKind, SettingsListRows>;

/** What the lists are read with (each delegate of Prisma has these). */
interface ListDelegate {
  findUnique(args: { where: { id: string }; select: { id: true; iconId: true } }): Promise<{ id: string; iconId: string | null } | null>;
}

/**
 * Model of a settings list, to read it.
 * @param {SettingsListKind} kind List.
 * @returns {ListDelegate} Its Prisma delegate (scoped to the current workspace, as every model).
 */
const delegate = (kind: SettingsListKind) => modelDelegate<ListDelegate>(SETTINGS_LISTS[kind]);

/**
 * Changes the look of an item of a settings list: its color and / or its image (replaced or removed). NOT_FOUND
 * « Élément introuvable. » when there is none (an archived one is refused by its mutation); a color given to an item
 * of a list without color is refused under `color`.
 * The item is read here, its row written by the domain of the list (`rows`).
 * @param {SettingsListRows} rows Writes of the rows of the list, given by its domain.
 * @param {SettingsListKind} kind List.
 * @param {string} id Item.
 * @param {object} input Look.
 * @param {string | null} [input.color] New color; null: none (where the list allows it). Optional.
 * @param {File | null} [input.icon] New image. Optional.
 * @param {boolean | null} [input.removeIcon] Removes the current image. Optional.
 * @returns {Promise<string | null>} Image id after the change.
 */
export async function changeLook(rows: SettingsListRows, kind: SettingsListKind, id: string, input: { color?: string | null; icon?: File | null; removeIcon?: boolean | null }): Promise<string | null> {
  if (input.color !== undefined && WITHOUT_COLOR.has(kind)) throw fieldError('color', 'Les éléments de cette liste n’ont pas de couleur.');
  const item = await orNotFound(delegate(kind).findUnique({ where: { id }, select: { id: true, iconId: true } }), 'Élément');
  // The same rule as every color of the app (#rrggbb).
  let color = input.color;
  if (color) {
    const parsed = colorSchema.safeParse(color);
    if (!parsed.success) throw fieldError('color', 'Couleur invalide (format #rrggbb).');
    color = parsed.data;
  }
  const iconId = await resolveIconUpdate(item.iconId, input);
  const data: Record<string, unknown> = {};
  if (color !== undefined) data.color = color;
  if (iconId !== undefined) data.iconId = iconId;
  if (Object.keys(data).length) await rows.writeOne(id, data);
  if (iconId !== undefined) await deleteOrphanIcons([item.iconId]);
  return iconId === undefined ? item.iconId : iconId;
}

/**
 * Puts the items of a flat settings list in the order given (each one's position is its index), all at once or not at
 * all; the positions are written by the domain of the list (`rows`).
 * @param {SettingsListRows} rows Writes of the rows of the list, given by its domain.
 * @param {string[]} ids Items, in their new order.
 * @returns {Promise<void>}
 */
export async function saveOrder(rows: SettingsListRows, ids: string[]): Promise<void> {
  await prisma.$transaction(ids.map((id, position) => rows.writeOne(id, atPosition(id, position).data)));
}
