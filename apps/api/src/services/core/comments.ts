import { modelDelegate } from './delegate';
import { commentBodySchema, daySchema, formatOptionalDay, occurrenceKey, parseOptionalDay, readOccurrenceKey } from '@ordo/shared';
import { prisma } from '../../db';
import type { Comment, Prisma } from '../../generated/prisma/client';
import { clientError, notFound, orNotFound, parseField } from '../../graphql/errors';
import { assertNotArchived, type ArchivableModel } from './archive';
import { deleteOrNotFound, findOrNotFound } from './lookup';
import { occurrenceRowMove, occurrenceRowsWhere, ownedRow, OWNED_ROW_SELECT, type OccurrenceRowStore } from './occurrence-rows';

/** Items that take comments, and their column on a comment. */
export const COMMENT_TARGETS = {
  TASK: 'taskId',
  ROUTINE: 'routineId',
  EVENT: 'eventId',
  SCHEDULE: 'scheduleId',
  TIME_ENTRY: 'timeEntryId',
  SHOPPING_LIST: 'shoppingListId',
  SHOPPING_PRODUCT: 'shoppingProductId',
  SHOPPING_ITEM: 'shoppingItemId',
  SHEET_ITEM: 'sheetItemId',
  STOCK_ITEM: 'stockItemId',
  DOCUMENT: 'documentId',
  IMPORTED_DOCUMENT: 'importedDocumentId',
  CATALOG_ITEM: 'catalogItemId',
  TREASURY_ENTRY: 'treasuryEntryId',
  BUDGET: 'budgetId',
  RELATION: 'relationId',
  LIBRARY_DOCUMENT: 'libraryDocumentId',
  MAIL: 'mailHeaderId',
} as const;
export type CommentTarget = keyof typeof COMMENT_TARGETS;

/**
 * Model of an item commented, and the archivable element that locks it: itself, or the element it is in (its field);
 * `parent`: the element it is in, which locks it too (a product in its base list).
 * `occurrences`: its comments are on one occurrence, of every routine (ALWAYS) or of a recurring event
 * only (RECURRING: a one-off event has a single occurrence, without date).
 */
type TargetModel = { model: string; lock?: ArchivableModel; via?: string; parent?: { lock: ArchivableModel; via: string }; occurrences?: 'ALWAYS' | 'RECURRING' };

/** Model of each item that takes comments (a mail is named by its Message-ID, kept on its server). */
const TARGET_MODELS: Record<Exclude<CommentTarget, 'MAIL'>, TargetModel> = {
  TASK: { model: 'task', lock: 'task' },
  ROUTINE: { model: 'routine', lock: 'routine', occurrences: 'ALWAYS' },
  EVENT: { model: 'calendarEvent', lock: 'calendarEvent', occurrences: 'RECURRING' },
  SCHEDULE: { model: 'workSchedule', lock: 'workSchedule' },
  TIME_ENTRY: { model: 'timeEntry' },
  SHOPPING_LIST: { model: 'shoppingList', lock: 'shoppingList' },
  SHOPPING_PRODUCT: { model: 'shoppingProduct', lock: 'shoppingProduct', parent: { lock: 'shoppingBaseList', via: 'baseListId' } },
  SHOPPING_ITEM: { model: 'shoppingItem', lock: 'shoppingList', via: 'listId' },
  SHEET_ITEM: { model: 'sheetItem', lock: 'sheet', via: 'sheetId' },
  STOCK_ITEM: { model: 'stockItem', lock: 'stockItem' },
  DOCUMENT: { model: 'accountingDocument', lock: 'accountingDocument' },
  IMPORTED_DOCUMENT: { model: 'importedDocument', lock: 'importedDocument' },
  CATALOG_ITEM: { model: 'catalogItem', lock: 'catalogItem' },
  TREASURY_ENTRY: { model: 'treasuryEntry', lock: 'treasuryEntry' },
  BUDGET: { model: 'treasuryBudget', lock: 'treasuryBudget' },
  RELATION: { model: 'treasuryRelation', lock: 'treasuryRelation' },
  LIBRARY_DOCUMENT: { model: 'libraryDocument' },
};

/** Model delegate able to find one record by id (`prisma.routine`…). */
interface FindDelegate {
  findUnique(args: { where: { id: string }; select: Record<string, true> }): PromiseLike<Record<string, unknown> | null>;
}

/**
 * Whether the comments of a kind of item are on its occurrences (routines and events).
 * @param {CommentTarget} target Kind of item.
 * @returns {boolean} On occurrences.
 */
export const onOccurrences = (target: CommentTarget): boolean => target !== 'MAIL' && TARGET_MODELS[target].occurrences !== undefined;

/**
 * Checks that the item a comment goes on exists and is not archived, nor in an archived element (an item of a sheet or
 * of a shopping list, a product of a base list): an archived element is read only, its comments too. For a routine or a recurring event, the
 * occurrence is required (its day); a one-off event and the other items take none.
 * @param {CommentTarget} target Kind of item.
 * @param {string} id Item id (Message-ID for a mail).
 * @param {string | null} [occurrenceDate] Occurrence (YYYY-MM-DD); none given: not checked (a comment already there). Optional.
 * @returns {Promise<Date | null>} Occurrence stored with the comment.
 */
async function assertTarget(target: CommentTarget, id: string, occurrenceDate?: string | null): Promise<Date | null> {
  if (target === 'MAIL') {
    // The mail itself is checked on its server by the caller (`assertMailAt`): the mail services are not read here.
    if (!id.trim()) throw notFound('Élément');
    if (occurrenceDate) throw clientError('BAD_USER_INPUT', 'Cet élément n’a pas d’occurrences.');
    return null;
  }
  const { model, lock, via, parent, occurrences } = TARGET_MODELS[target];
  const select = { [via ?? 'id']: true, ...(parent ? { [parent.via]: true } : {}), ...(occurrences === 'RECURRING' ? { recurrence: true } : {}) } as Record<string, true>;
  const item = await orNotFound(modelDelegate<FindDelegate>(model).findUnique({ where: { id }, select }), 'Élément');
  if (lock) await assertNotArchived(lock, item[via ?? 'id'] as string);
  if (parent) await assertNotArchived(parent.lock, item[parent.via] as string);
  if (occurrenceDate === undefined) return null;
  const dated = occurrences === 'ALWAYS' || (occurrences === 'RECURRING' && item.recurrence !== null);
  if (!dated) {
    if (occurrenceDate) throw clientError('BAD_USER_INPUT', 'Cet élément n’a pas d’occurrences.');
    return null;
  }
  if (!occurrenceDate) throw clientError('BAD_USER_INPUT', 'Occurrence manquante.');
  return parseOptionalDay(parseField('occurrenceDate', daySchema(), occurrenceDate));
}

/**
 * Filter of the comments of an item: those of one of its occurrences for a routine or an event (null: a one-off event),
 * else all of them.
 * @param {CommentTarget} target Kind of item.
 * @param {string} id Item id (Message-ID for a mail).
 * @param {string | null} [occurrenceDate] Occurrence (YYYY-MM-DD). Optional.
 * @returns {Prisma.CommentWhereInput} Filter.
 */
export function commentsWhere(target: CommentTarget, id: string, occurrenceDate: string | null = null): Prisma.CommentWhereInput {
  return { [COMMENT_TARGETS[target]]: id, ...(onOccurrences(target) ? { occurrenceDate: parseOptionalDay(occurrenceDate) } : {}) };
}

/**
 * Checks that the item of a comment can still take changes (assertTarget).
 * @param {string} id Comment id.
 * @returns {Promise<Comment>} The comment.
 */
async function assertCommentTarget(id: string): Promise<Comment> {
  const comment = await findOrNotFound(prisma.comment, id, 'Commentaire');
  const target = (Object.keys(COMMENT_TARGETS) as CommentTarget[]).find((kind) => comment[COMMENT_TARGETS[kind]]);
  if (target) await assertTarget(target, comment[COMMENT_TARGETS[target]]!);
  return comment;
}

/** Every target of a comment emptied, before another one is set. */
const NO_TARGET = Object.fromEntries(Object.values(COMMENT_TARGETS).map((column) => [column, null])) as Record<(typeof COMMENT_TARGETS)[CommentTarget], null>;

/** The GitHub link of a task's comment, emptied: only a task's comments are synchronized with GitHub. */
const NO_GITHUB_LINK = { githubCommentId: null, githubBody: null, githubAuthor: null } as const;

/**
 * Moves comments to another item (a task made a routine, a routine made a task), with their ids and text: on one of
 * its occurrences for a routine or a recurring event. Moved off a task, a comment loses its GitHub link.
 * @param {Prisma.CommentWhereInput} where Comments moved.
 * @param {CommentTarget} target Kind of the item they go to.
 * @param {string} id Item they go to.
 * @param {Date | null} occurrenceDate Occurrence they go to (null: an item without occurrences, or a one-off event).
 * @param {Prisma.TransactionClient} [client] Client or transaction. Optional. Default = the client of the workspace.
 * @returns {Promise<void>}
 */
export async function moveComments(where: Prisma.CommentWhereInput, target: CommentTarget, id: string, occurrenceDate: Date | null, client: Prisma.TransactionClient = prisma): Promise<void> {
  await client.comment.updateMany({ where, data: { ...NO_TARGET, ...(target === 'TASK' ? {} : NO_GITHUB_LINK), [COMMENT_TARGETS[target]]: id, occurrenceDate } });
}

/** Kinds of items whose comments are on their occurrences. */
export type OccurrenceTarget = 'ROUTINE' | 'EVENT';

/**
 * Places the comments of routines or events written before they were on occurrences (`occurrenceDate`
 * empty on a routine, or on a recurring event; a one-off event's are its own), the first time they are read, and saves
 * them there.
 * @param {OccurrenceTarget} target Kind of items.
 * @param {readonly string[]} ids Items read.
 * @param {(itemIds: string[]) => Promise<(itemId: string, createdAt: Date) => string | null>} placer Occurrence of a comment
 * of an item, from the day it was written (null: left, a one-off event).
 * @returns {Promise<void>}
 */
export async function placeLegacyComments(
  target: OccurrenceTarget,
  ids: readonly string[],
  placer: (itemIds: string[]) => Promise<(itemId: string, createdAt: Date) => string | null>,
): Promise<void> {
  const column = COMMENT_TARGETS[target];
  if (!ids.length) return;
  const legacy = await prisma.comment.findMany({ where: { [column]: { in: [...new Set(ids)] }, occurrenceDate: null }, select: { id: true, createdAt: true, routineId: true, eventId: true } });
  if (!legacy.length) return;
  const place = await placer([...new Set(legacy.map((comment) => comment[column]!))]);
  const byDay = new Map<string, string[]>();
  for (const comment of legacy) {
    const day = place(comment[column]!, comment.createdAt);
    if (day) byDay.set(day, [...(byDay.get(day) ?? []), comment.id]);
  }
  for (const [day, commentIds] of byDay) await prisma.comment.updateMany({ where: { id: { in: commentIds }, occurrenceDate: null }, data: { occurrenceDate: parseOptionalDay(day) } });
}

/** The comments as rows kept per occurrence of an event or a routine: they follow their occurrence (`remapRows`). */
export const COMMENT_OCCURRENCE_ROWS: OccurrenceRowStore = {
  find: async (owner, query, client) =>
    (await client.comment.findMany({ where: occurrenceRowsWhere(owner, query) as Prisma.CommentWhereInput, select: OWNED_ROW_SELECT })).map((row) => ownedRow(owner, row)),
  move: (owner, ids, to, day, client) => client.comment.updateMany({ where: { id: { in: [...ids] } }, data: occurrenceRowMove(owner, to, day) as Prisma.CommentUncheckedUpdateManyInput }),
};

/** Occurrences about to be deleted: one (`on`), from one on (`from`), or every one (neither). */
export interface GoneCommentOccurrences {
  id: string;
  /** One occurrence (its day). */
  on?: string;
  /** Every occurrence from that day on. */
  from?: string;
  /** With `from`: occurrences from that day on that stay. */
  except?: readonly string[];
}

/** Items and occurrences about to be deleted, whose comments go with them. */
export interface GoneComments {
  routineIds?: readonly string[];
  routines?: readonly GoneCommentOccurrences[];
  events?: readonly GoneCommentOccurrences[];
}

/**
 * Filter of the rows kept per occurrence that a deletion takes (comments, checklists, links of a routine with events):
 * those of the routines deleted, and of the occurrences of routines and events deleted.
 * @param {GoneComments} gone Items and occurrences deleted.
 * @param {'occurrenceDate' | 'date'} [day] Column of the day of the rows. Optional. Default = `occurrenceDate`.
 * @returns {Record<string, unknown>[]} Filters (none: nothing).
 */
export function goneOccurrenceRowsWhere(gone: GoneComments, day: 'occurrenceDate' | 'date' = 'occurrenceDate'): Record<string, unknown>[] {
  const occurrences = (column: 'routineId' | 'eventId', items: readonly GoneCommentOccurrences[] = []) =>
    items.map((item): Record<string, unknown> => ({
      [column]: item.id,
      ...(item.on
        ? { [day]: parseOptionalDay(item.on) }
        : item.from
          ? { [day]: { gte: parseOptionalDay(item.from), ...(item.except?.length && { notIn: item.except.map((date) => parseOptionalDay(date)!) }) } }
          : {}),
    }));
  return [...(gone.routineIds?.length ? [{ routineId: { in: [...gone.routineIds] } }] : []), ...occurrences('routineId', gone.routines), ...occurrences('eventId', gone.events)];
}

/**
 * Filter of the comments a deletion takes (`goneOccurrenceRowsWhere`).
 * @param {GoneComments} gone Items and occurrences deleted.
 * @returns {Prisma.CommentWhereInput[]} Filters (none: nothing).
 */
const goneCommentsWhere = (gone: GoneComments): Prisma.CommentWhereInput[] => goneOccurrenceRowsWhere(gone) as Prisma.CommentWhereInput[];

/**
 * Number of comments a deletion takes with it, for its confirmation.
 * @param {GoneComments} gone Items and occurrences deleted.
 * @returns {Promise<number>} Comments.
 */
export async function commentsLostOnDelete(gone: GoneComments): Promise<number> {
  const any = goneCommentsWhere(gone);
  return any.length ? prisma.comment.count({ where: { OR: any } }) : 0;
}

/** A comment deleted with its occurrence, as « Annuler » gives it back: its text and its dates. */
export interface CommentSnapshot {
  body: string;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Deletes the comments of occurrences deleted (those of whole items go with them, `onDelete: Cascade`).
 * @param {GoneComments} gone Occurrences deleted.
 * @param {Prisma.TransactionClient} [client] Client or transaction. Optional. Default = the client of the workspace.
 * @returns {Promise<CommentSnapshot[]>} Comments deleted, oldest first (for an undo).
 */
export async function deleteGoneComments(gone: GoneComments, client: Prisma.TransactionClient = prisma): Promise<CommentSnapshot[]> {
  const any = goneCommentsWhere(gone);
  if (!any.length) return [];
  const deleted = await client.comment.findMany({ where: { OR: any }, select: { body: true, createdAt: true, updatedAt: true }, orderBy: { createdAt: 'asc' } });
  await client.comment.deleteMany({ where: { OR: any } });
  return deleted;
}

/**
 * Gives back the comments of an occurrence deleted then restored (« Annuler »): on that occurrence, with their text
 * (checked again) and dates.
 * @param {OccurrenceTarget} target Kind of item.
 * @param {string} id Item.
 * @param {string} occurrenceDate Occurrence restored (YYYY-MM-DD).
 * @param {readonly CommentSnapshot[]} comments Comments deleted with it.
 * @returns {Promise<void>}
 */
export async function restoreComments(target: OccurrenceTarget, id: string, occurrenceDate: string, comments: readonly CommentSnapshot[]): Promise<void> {
  if (!comments.length) return;
  const day = parseOptionalDay(parseField('occurrenceDate', daySchema(), occurrenceDate));
  await prisma.comment.createMany({
    data: comments.map((comment) => ({ body: commentBody(comment.body), createdAt: comment.createdAt, updatedAt: comment.updatedAt, [COMMENT_TARGETS[target]]: id, occurrenceDate: day })),
  });
}

/**
 * Body of a comment, checked (markdown, not empty).
 * @param {string} body Markdown.
 * @returns {string} Body.
 */
export function commentBody(body: string): string {
  return parseField('body', commentBodySchema, body);
}

/**
 * Number of comments of items of a kind; for routines and events, of occurrences, named by their key (`occurrenceKey`:
 * « id|YYYY-MM-DD », the id alone for a one-off event).
 * @param {CommentTarget} target Kind of items.
 * @param {string[]} ids Items (occurrence keys for routines and events).
 * @returns {Promise<{ id: string, count: number }[]>} Counts (every item asked, 0 included).
 */
export async function commentCounts(target: CommentTarget, ids: string[]): Promise<{ id: string; count: number }[]> {
  const column = COMMENT_TARGETS[target];
  const dated = onOccurrences(target);
  const items = [...new Set(ids.map((id) => (dated ? readOccurrenceKey(id).id : id)))];
  const groups = items.length
    ? await prisma.comment.groupBy({ by: dated ? [column, 'occurrenceDate'] : [column], where: { [column]: { in: items } }, _count: { _all: true } })
    : [];
  const keyOf = (group: Record<string, unknown>) => (dated ? occurrenceKey(group[column] as string, formatOptionalDay(group.occurrenceDate as Date | null)) : (group[column] as string));
  const counts = new Map(groups.map((group) => [keyOf(group as Record<string, unknown>), group._count._all]));
  return [...new Set(ids)].map((id) => ({ id, count: counts.get(id) ?? 0 }));
}

/**
 * Comments an item (not an archived one); a routine or a recurring event on one of its occurrences.
 * @param {CommentTarget} target Kind of item.
 * @param {string} id Item id (Message-ID for a mail).
 * @param {string} body Markdown.
 * @param {string | null} [occurrenceDate] Occurrence (YYYY-MM-DD): required for a routine and a recurring event. Optional.
 * @returns {Promise<Comment>} Comment.
 */
export async function addComment(target: CommentTarget, id: string, body: string, occurrenceDate: string | null = null): Promise<Comment> {
  const text = commentBody(body);
  const occurrence = await assertTarget(target, id, occurrenceDate ?? null);
  return prisma.comment.create({ data: { body: text, [COMMENT_TARGETS[target]]: id, occurrenceDate: occurrence } });
}

/**
 * Deletes the comments of mails deleted for good (from the trash, or from an account without one; a draft deleted).
 * @param {readonly string[]} messageIds Message-IDs of the mails.
 * @returns {Promise<void>}
 */
export async function deleteMailComments(messageIds: readonly string[]): Promise<void> {
  if (messageIds.length) await prisma.comment.deleteMany({ where: { mailHeaderId: { in: [...messageIds] } } });
}

/**
 * Changes a comment (not one of an archived item).
 * @param {string} id Comment id.
 * @param {string} body Markdown.
 * @returns {Promise<Comment>} Comment.
 */
export async function updateComment(id: string, body: string): Promise<Comment> {
  const text = commentBody(body);
  await assertCommentTarget(id);
  return prisma.comment.update({ where: { id }, data: { body: text } });
}

/**
 * Deletes a comment (not one of an archived item).
 * @param {string} id Comment id.
 * @returns {Promise<Comment>} The comment deleted (its GitHub comment, for a task's comment synchronized, deleted there by the caller).
 */
export async function deleteComment(id: string): Promise<Comment> {
  const comment = await assertCommentTarget(id);
  await deleteOrNotFound(prisma.comment.deleteMany({ where: { id } }), 'Commentaire');
  return comment;
}

/** Columns a GitHub sync writes on a task's comment: its text and its GitHub comment (id, last body synchronized, author). */
export type SyncedCommentData = Pick<Prisma.CommentUpdateInput, 'body' | 'githubCommentId' | 'githubBody' | 'githubAuthor'>;

/**
 * Writes what a GitHub sync gives a task's comment, as given: the text is the one of GitHub or of Ordo already, the item
 * is not checked (an archived task is synchronized as any other).
 * @param {string} id Comment.
 * @param {SyncedCommentData} data Columns to write.
 * @returns {Promise<void>}
 */
export async function writeSyncedComment(id: string, data: SyncedCommentData): Promise<void> {
  await prisma.comment.update({ where: { id }, data });
}

/**
 * Deletes a task's comment deleted on GitHub (the item is not checked, as for `writeSyncedComment`).
 * @param {string} id Comment.
 * @returns {Promise<void>}
 */
export async function deleteSyncedComment(id: string): Promise<void> {
  await prisma.comment.delete({ where: { id } });
}

/**
 * Creates a task's comment copied from GitHub, with its date and its GitHub comment.
 * @param {object} data Comment.
 * @param {string} data.taskId Task.
 * @param {string} data.body Text, as on GitHub.
 * @param {Date} data.createdAt Date of the comment on GitHub.
 * @param {string} data.githubCommentId GitHub comment.
 * @param {string | null} data.githubAuthor Its author on GitHub.
 * @returns {Promise<void>}
 */
export async function addSyncedComment(data: { taskId: string; body: string; createdAt: Date; githubCommentId: string; githubAuthor: string | null }): Promise<void> {
  await prisma.comment.create({ data: { ...data, githubBody: data.body } });
}

/**
 * Comments tasks with a text written by the app (a GitHub sync saying what it did): neither the text nor the tasks are
 * checked. Not yet sent, so that it can go in a batch (`prisma.$transaction([...])`).
 * @param {readonly string[]} taskIds Tasks.
 * @param {string} body Text.
 * @returns {Prisma.PrismaPromise<Prisma.BatchPayload>} Creation, not yet sent.
 */
export function addAppTaskComments(taskIds: readonly string[], body: string): Prisma.PrismaPromise<Prisma.BatchPayload> {
  return prisma.comment.createMany({ data: taskIds.map((taskId) => ({ taskId, body })) });
}

/**
 * Clears the GitHub link of comments (their GitHub comment and last body synchronized; their GitHub author kept). Not yet
 * sent, so that it can go in a batch.
 * @param {Prisma.CommentWhereInput} where Comments.
 * @returns {Prisma.PrismaPromise<Prisma.BatchPayload>} Write, not yet sent.
 */
export function forgetGithubComments(where: Prisma.CommentWhereInput): Prisma.PrismaPromise<Prisma.BatchPayload> {
  return prisma.comment.updateMany({ where, data: { githubCommentId: null, githubBody: null } });
}
