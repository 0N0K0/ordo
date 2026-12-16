import { savedCountdownLinksSchema, savedCountdownSchema, type SavedCountdownTarget } from '@ordo/shared';
import { z } from 'zod';
import { prisma } from '../../db';
import type { Prisma, SavedCountdown } from '../../generated/prisma/client';
import { orNotFound, parseInput } from '../../graphql/errors';
import { activeIds, assertNotArchived, refuseArchived } from '../core/archive';
import { createLabelService, type LabelRows } from '../core/labels';
import { linkedIds, linkRows, relinkRows } from '../core/relations';

/**
 * Saved timers (« minuteurs enregistrés ») of the workspace: a settings list (name, color, image, duration, ringtone,
 * manual order, archive), each started again in one click, alone or from the tasks, routines, events and lists it is
 * linked to. Started, it is a timer of the user (`Countdown`) copying its name, duration and ringtone.
 */

/** Writes of the saved timers. */
export const SAVED_COUNTDOWN_ROWS: LabelRows<SavedCountdown> = {
  insertOne: (data) => prisma.savedCountdown.create({ data: data as Prisma.SavedCountdownUncheckedCreateInput }),
  writeOne: (id, data) => prisma.savedCountdown.update({ where: { id }, data }),
  removeById: (id) => prisma.savedCountdown.deleteMany({ where: { id } }),
};

/** CRUD of the saved timers: a name taken is a conflict; a null ringtone is the one of the settings. */
export const savedCountdowns = createLabelService<SavedCountdown>(
  'savedCountdown',
  SAVED_COUNTDOWN_ROWS,
  { notFound: 'Minuteur', conflict: 'Un minuteur porte déjà ce libellé.' },
  { schema: savedCountdownSchema, clearable: ['ringtone'] },
);

/**
 * Items timers are launched from: model of each, its name in the errors, its relation on the saved timers, and its
 * column on a timer (`Countdown`) and on the rows of its links to the saved timers (`TaskSavedCountdown.taskId`…).
 */
export const COUNTDOWN_ITEMS = {
  TASK: { model: 'task', what: 'Tâche', relation: 'tasks', field: 'taskId' },
  ROUTINE: { model: 'routine', what: 'Routine', relation: 'routines', field: 'routineId' },
  EVENT: { model: 'calendarEvent', what: 'Évènement', relation: 'events', field: 'eventId' },
  LIST: { model: 'list', what: 'Liste', relation: 'lists', field: 'listId' },
} as const;

/** An item with its saved timers, as loaded to link them. */
interface LinkedItem {
  archivedAt: Date | null;
  calendarId?: string;
  savedCountdowns: { savedCountdownId: string }[];
}

/** Saved timers of an item, as sent: each once, 20 at most (the error under the field). */
const linksInput = z.object({ savedCountdownIds: savedCountdownLinksSchema });

/** What the four item models share to link saved timers. */
interface LinkDelegate {
  findUnique(args: { where: { id: string }; include: { savedCountdowns: { select: { savedCountdownId: true } } } }): PromiseLike<LinkedItem | null>;
  update(args: { where: { id: string }; data: { savedCountdowns: ReturnType<typeof relinkRows<'savedCountdownId'>> } }): PromiseLike<unknown>;
}

/**
 * Prisma delegate of an item.
 * @param {SavedCountdownTarget} target Kind of item.
 * @returns {LinkDelegate} Delegate.
 */
const delegateOf = (target: SavedCountdownTarget): LinkDelegate => prisma[COUNTDOWN_ITEMS[target].model] as unknown as LinkDelegate;

/**
 * Sets the saved timers of a task, a routine, an event (its whole series) or a list, in place of the current ones;
 * refused on an archived item (an event of an archived calendar too); a saved timer archived is not newly chosen (one
 * already there stays).
 * @param {SavedCountdownTarget} target Kind of item.
 * @param {string} id Item.
 * @param {readonly string[]} ids Saved timers, 20 at most.
 * @returns {Promise<void>}
 */
export async function setSavedCountdownLinks(target: SavedCountdownTarget, id: string, ids: readonly string[]): Promise<void> {
  const wanted = parseInput(linksInput, { savedCountdownIds: ids }).savedCountdownIds;
  const model = delegateOf(target);
  const item = await orNotFound(model.findUnique({ where: { id }, include: { savedCountdowns: { select: { savedCountdownId: true } } } }), COUNTDOWN_ITEMS[target].what);
  refuseArchived(item);
  // An event of an archived calendar is read only too.
  if (target === 'EVENT') await assertNotArchived('calendar', item.calendarId);
  const current = linkedIds(item.savedCountdowns, 'savedCountdownId');
  await activeIds(prisma.savedCountdown, wanted, 'Minuteur', { keep: current, field: 'savedCountdownIds' });
  await model.update({ where: { id }, data: { savedCountdowns: relinkRows('savedCountdownId', wanted) } });
}

/** Client able to read the saved timers (the scoped client, or a transaction). */
type SavedCountdownReader = Pick<typeof prisma, 'savedCountdown'> | Prisma.TransactionClient;

/**
 * Saved timers of an item, as the item made of it keeps them (a copy, a task turned into a routine and back, a series
 * split, an event postponed).
 * @param {SavedCountdownTarget} target Kind of the item.
 * @param {string} id Item.
 * @param {SavedCountdownReader} [client] Client or transaction. Optional. Default = the scoped client.
 * @returns {Promise<{ create: { savedCountdownId: string }[] }>} Links of the new item (nested write of its relation).
 */
export async function linkedSavedCountdowns(target: SavedCountdownTarget, id: string, client: SavedCountdownReader = prisma): Promise<{ create: { savedCountdownId: string }[] }> {
  const { relation, field } = COUNTDOWN_ITEMS[target];
  const saved = await client.savedCountdown.findMany({ where: { [relation]: { some: { [field]: id } } }, select: { id: true } });
  return linkRows('savedCountdownId', saved.map((row) => row.id));
}
