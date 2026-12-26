import { ancestorsOf, dayIn, groupBy, mapById, subtreeOf } from '@ordo/shared';
import type { GraphQLError } from 'graphql';
import { prisma } from '../../db';
import type { Prisma } from '../../generated/prisma/client';
import { modelDelegate } from './delegate';
import { clientError, fieldError, notFound, orNotFound } from '../../graphql/errors';
import { assertAllExist, type FindRecordDelegate, findOrNotFound } from './lookup';
import { SETTINGS_LISTS } from './settings-lists';
import { BY_POSITION } from './ordering';
import { PARIS } from '../../today';
import { DRAFT_PARENT_MESSAGE } from '@ordo/shared';
import { DRAFT_ARCHIVED_MESSAGE, DRAFTED_ALONG, NOT_DRAFT } from './draft-rules';

/** Bulk archive or restore of tasks or routines whose transaction ran out of time (rolled back). */
export const BULK_ARCHIVE_TIMEOUT_ERROR = 'L’archivage a pris trop de temps : rien n’a été changé. Réessayez avec moins d’éléments.';

/** Message of the error refusing a change of an archived element (or of its sub-elements). */
export const ARCHIVED_MESSAGE = 'Élément archivé : restaurez-le pour le modifier.';

/**
 * Messages refusing an archived element of another workspace (it is not restored from here, so not
 * `ARCHIVED_MESSAGE`): a calendar or a kind of schedules subscribed to.
 */
export const FOREIGN_ARCHIVED_MESSAGES = {
  // eslint-disable-next-line no-restricted-syntax -- the archived element of another workspace: cannot be restored from here.
  calendar: 'Ce calendrier est archivé.',
  // eslint-disable-next-line no-restricted-syntax -- the archived element of another workspace: cannot be restored from here.
  scheduleType: 'Ce type est archivé.',
} as const;

/** Main elements of the features archived through the generic mutation, by kind: the Prisma model of each. */
const MAIN = {
  MILESTONE: 'milestone',
  SPRINT: 'sprint',
  DASHBOARD: 'dashboard',
  CALENDAR_EVENT: 'calendarEvent',
  WORK_SCHEDULE: 'workSchedule',
  ACCOUNTING_DOCUMENT: 'accountingDocument',
  RECURRING_INVOICE: 'recurringInvoice',
  IMPORTED_DOCUMENT: 'importedDocument',
  TREASURY_ENTRY: 'treasuryEntry',
  TREASURY_BUDGET: 'treasuryBudget',
  TREASURY_RELATION: 'treasuryRelation',
  SHOPPING_LIST: 'shoppingList',
  SHOPPING_ORDER: 'shoppingOrder',
  SHOPPING_PRODUCT: 'shoppingProduct',
  LIST: 'list',
  CONTRIBUTOR: 'contributor',
  CLIENT_CONTACT: 'clientContact',
  MAIL_ACCOUNT: 'mailAccount',
  CATALOG_ITEM: 'catalogItem',
} as const;

/**
 * Elements archived through the generic mutation, by kind: the main elements of the features and every settings list
 * (same kinds as `SettingsListKind`). Clients, projects, tasks and routines keep their own mutations (their cascades).
 */
export const ARCHIVABLE = { ...MAIN, ...SETTINGS_LISTS } as const;

export type ArchivableKind = keyof typeof ARCHIVABLE;

/** Prisma model (delegate name) of an element that can be archived, those with their own mutations included. */
export type ArchivableModel = (typeof ARCHIVABLE)[ArchivableKind] | 'client' | 'project' | 'task' | 'routine';

/** What the archivable models are read with (each delegate of Prisma has these). */
interface ArchiveDelegate {
  count(args: { where: Record<string, unknown> }): PromiseLike<number>;
  findMany(args: { where: Record<string, unknown>; select: { id: true } }): PromiseLike<{ id: string }[]>;
}

/**
 * Write of the archive (an archive date) or of the restore (null) of rows of one kind, on their own, given by the
 * domain that owns them (`archivedRows`, or `archivedOnTheirOwn` for rows also archived along with a parent); several
 * queries run in order in the same transaction (a lock of the rows taken first: the categories, `lockCategories`).
 */
export type ArchiveWrite = (ids: string[], archivedAt: Date | null) => Prisma.PrismaPromise<unknown> | Prisma.PrismaPromise<unknown>[];

/** Writes of the archive of every kind of the generic mutation, each given by the domain of its rows. */
export type ArchiveWrites = Record<ArchivableKind, ArchiveWrite>;

/**
 * Prisma arguments of an archive or a restore of rows on their own (for the `ArchiveWrite` of the domains).
 * @param {string[]} ids Rows.
 * @param {Date | null} archivedAt Date of the archive, null for a restore.
 * @returns {{ where: { id: { in: string[] } }, data: { archivedAt: Date | null } }} Arguments of `updateMany`.
 */
// eslint-disable-next-line no-restricted-syntax -- archivedRows itself.
export const archivedRows = (ids: string[], archivedAt: Date | null) => ({ where: { id: { in: ids } }, data: { archivedAt } });

/**
 * Prisma arguments of an archive or a restore on their own of rows also archived along with a parent (contributors,
 * contacts of clients): archived or restored here, they are on their own (`archivedByCascade` cleared).
 * @param {string[]} ids Rows.
 * @param {Date | null} archivedAt Date of the archive, null for a restore.
 * @returns {{ where: { id: { in: string[] } }, data: { archivedAt: Date | null, archivedByCascade: false } }} Arguments of `updateMany`.
 */
// eslint-disable-next-line no-restricted-syntax -- archivedOnTheirOwn itself.
export const archivedOnTheirOwn = (ids: string[], archivedAt: Date | null) => ({ where: { id: { in: ids } }, data: { archivedAt, archivedByCascade: false as const } });

/**
 * Elements of the generic mutation read only through their parent while it is archived, and their relation to it: an
 * event of an archived calendar, a dashboard, milestone or sprint of an archived project. They are neither archived nor
 * restored then.
 */
const LOCKED_BY: Partial<Record<ArchivableKind, string>> = { CALENDAR_EVENT: 'calendar', DASHBOARD: 'project', MILESTONE: 'project', SPRINT: 'project' };

/** Elements by kind. */
export type ArchiveTargets = Partial<Record<ArchivableKind, readonly string[]>>;

/** What archiving or restoring elements of a kind does besides. */
export interface ArchiveOptions {
  /** Elements of other kinds archived and restored with them (the people linked to them), from the elements given. Optional. Default = none. */
  along?: (ids: string[]) => Promise<ArchiveTargets>;
  /** Run once found, before the change, with the elements whose state changes, by kind (those along included); what it returns runs once the change is saved. Optional. Default = none. */
  settle?: (changing: ArchiveTargets) => Promise<(() => Promise<void>) | void>;
  /** Other writes saved in the same transaction as the change, from the elements whose state changes, by kind (those along included). Optional. Default = none. */
  writes?: (changing: ArchiveTargets) => Prisma.PrismaPromise<unknown>[];
}

/**
 * Whether a value is a kind of the generic mutation (else a Prisma model).
 * @param {ArchivableKind | ArchivableModel} target Kind or model.
 * @returns {boolean} A kind.
 */
const isKind = (target: ArchivableKind | ArchivableModel): target is ArchivableKind => target in ARCHIVABLE;

/**
 * Prisma model of a kind or model.
 * @param {ArchivableKind | ArchivableModel} target Kind or model.
 * @returns {ArchivableModel} Model.
 */
const modelOf = (target: ArchivableKind | ArchivableModel): ArchivableModel => (isKind(target) ? ARCHIVABLE[target] : target);

/**
 * Delegate of a model, to read it.
 * @param {ArchivableModel} model Model.
 * @returns {ArchiveDelegate} Its Prisma delegate (scoped to the current workspace, as every model).
 */
const delegate = (model: ArchivableModel) => modelDelegate<ArchiveDelegate>(model);

/**
 * Condition of the elements archived, or not (every model tells it by its `archivedAt` date).
 * @param {boolean} archived Archived ones (else the others).
 * @returns {Record<string, unknown>} Prisma `where`.
 */
const archivedWhere = (archived: boolean): Record<string, unknown> => ({ archivedAt: archived ? { not: null } : null });

/**
 * Archives or restores elements of a kind, all at once (an id given twice counts once), with the elements of other
 * kinds that go along with them (`along`), in one transaction. Archiving keeps the date of those archived already.
 * Elements read only through their archived parent (`LOCKED_BY`: an event of an archived calendar…) are refused.
 * `settle` runs once they are found, before they change: what it does elsewhere (the occurrences of routines a
 * schedule, a kind or a person archived makes disappear, asked then; their comments deleted by what it returns, once
 * saved). `writes` are saved with the change, in the same transaction (the subscriptions of other workspaces to an
 * archived calendar or kind of schedules). The rows are written by the domain of each kind (`rows`): this engine only
 * decides which change, and when.
 * @param {ArchiveWrites} rows Writes of the archive of each kind, given by their domains.
 * @param {ArchivableKind} kind Kind of the elements.
 * @param {readonly string[]} ids Elements.
 * @param {boolean} archived Archives (else restores).
 * @param {ArchiveOptions} [options] Elements along and what it does elsewhere. Optional. Default = none.
 * @returns {Promise<void>}
 */
export async function archiveElements(rows: ArchiveWrites, kind: ArchivableKind, ids: readonly string[], archived: boolean, { along, settle, writes }: ArchiveOptions = {}): Promise<void> {
  const unique = [...new Set(ids)];
  await assertAllExist(delegate(ARCHIVABLE[kind]), unique, 'Élément');
  if (!unique.length) return;
  const targets = new Map<ArchivableKind, Set<string>>([[kind, new Set(unique)]]);
  for (const [other, otherIds] of Object.entries(along ? await along(unique) : {}) as [ArchivableKind, readonly string[]][]) {
    targets.set(other, new Set([...(targets.get(other) ?? []), ...otherIds]));
  }
  // Only those whose state changes.
  const changing: ArchiveTargets = {};
  for (const [target, targetIds] of targets) {
    changing[target] = (await delegate(ARCHIVABLE[target]).findMany({ where: { id: { in: [...targetIds] }, ...archivedWhere(!archived) }, select: { id: true } })).map((item) => item.id);
  }
  for (const [target, parent] of Object.entries(LOCKED_BY) as [ArchivableKind, string][]) await assertParentsActive(delegate(ARCHIVABLE[target]), changing[target], parent);
  const after = settle && Object.values(changing).some((list) => list.length) ? await settle(changing) : undefined;
  const archivedAt = archived ? new Date() : null;
  await prisma.$transaction([
    ...(Object.entries(changing) as [ArchivableKind, string[]][]).flatMap(([target, targetIds]) => rows[target](targetIds, archivedAt)),
    ...(writes?.(changing) ?? []),
  ]);
  if (after) await after();
}

/** How a value chosen in a form is checked: the values it had stay valid, the error shows under its field. */
export interface ChosenOptions {
  /** Values already there (the current value or values of the field): accepted even if archived. Optional. */
  keep?: string | readonly (string | null | undefined)[] | null;
  /** Field of the input (« categoryId », « lines.0.categoryId »): the error shows under it. Optional. Default = a toast. */
  field?: string;
}

/**
 * Refuses an archived element (BAD_USER_INPUT « Élément archivé… »): a change of it, or a value newly chosen in a
 * form (with `field`, the error shows under the field; the values in `keep` stay valid). Nothing is
 * checked without id nor for an element that does not exist (its own lookup tells it).
 * @param {ArchivableKind | ArchivableModel} target Kind or Prisma model of the element (« LIST », « list »…).
 * @param {string | null | undefined} id Element. Optional.
 * @param {ChosenOptions} [options] Values kept and field of a chosen value. Optional.
 * @returns {Promise<void>}
 */
export async function assertNotArchived(target: ArchivableKind | ArchivableModel, id: string | null | undefined, options: ChosenOptions = {}): Promise<void> {
  if (id) await assertNoneArchived(target, [id], options);
}

/** Delegate of a tree (tasks, routines) reading its drafts under a parent, and their ancestors. */
interface DraftUnderDelegate {
  findMany(args: { where: Record<string, unknown>; select: { archivedAt: true; draft: true; parentId: true } }): PromiseLike<MaybeDraftUnder[]>;
}

/** What a draft under a parent is read with, and its ancestors. */
const DRAFT_UNDER_SELECT = { archivedAt: true, draft: true, parentId: true } as const;

/**
 * Refuses elements when one of them is archived (BAD_USER_INPUT « Élément archivé… »), as `assertNotArchived`; of a
 * tree (tasks, routines), also a draft read only through an archived ancestor (`refuseArchivedTreeItem`).
 * @param {ArchivableKind | ArchivableModel} target Kind or Prisma model of the elements.
 * @param {readonly (string | null | undefined)[] | null | undefined} ids Elements (empty values skipped). Optional.
 * @param {ChosenOptions} [options] Values kept and field of chosen values. Optional.
 * @returns {Promise<void>}
 */
export async function assertNoneArchived(target: ArchivableKind | ArchivableModel, ids: readonly (string | null | undefined)[] | null | undefined, options: ChosenOptions = {}): Promise<void> {
  const kept = keptIds(options.keep);
  const checked = [...new Set(ids ?? [])].filter((id): id is string => !!id && !kept.has(id));
  if (!checked.length) return;
  const model = modelOf(target);
  if (await delegate(model).count({ where: { id: { in: checked }, ...archivedWhere(true) } })) throw archivedError(options.field);
  if (model !== 'task' && model !== 'routine') return;
  // Archiving a parent leaves its drafts out: read only through it. Their ancestors read a level at a time, up through
  // the drafts (any other sub-item of an archived one is archived).
  const items = modelDelegate<DraftUnderDelegate>(model);
  let level = await items.findMany({ where: { id: { in: checked }, draft: true, parentId: { not: null } }, select: DRAFT_UNDER_SELECT });
  while (level.length) {
    const parents = [...new Set(level.flatMap((item) => (item.draft && item.parentId ? [item.parentId] : [])))];
    level = parents.length ? await items.findMany({ where: { id: { in: parents } }, select: DRAFT_UNDER_SELECT }) : [];
    for (const parent of level) refuseArchived(parent, options.field);
  }
}

/** Model delegate able to count records (`prisma.calendarEvent`, `prisma.milestone`…). */
interface CountDelegate {
  count(args: { where: Record<string, unknown> }): PromiseLike<number>;
}

/**
 * Refuses elements read only through their archived parent (BAD_USER_INPUT « Élément archivé… »): an event of an
 * archived calendar, a milestone of an archived project. Those in `keep` stay valid; empty values are skipped, a
 * missing element is not checked (its own lookup tells it).
 * @param {CountDelegate} model Model delegate of the elements (`prisma.calendarEvent`…).
 * @param {readonly (string | null | undefined)[] | null | undefined} ids Elements. Optional.
 * @param {string} parent Relation to their parent (« calendar », « project »).
 * @param {ChosenOptions} [options] Elements kept and field of the error. Optional.
 * @returns {Promise<void>}
 */
export async function assertParentsActive(model: CountDelegate, ids: readonly (string | null | undefined)[] | null | undefined, parent: string, options: ChosenOptions = {}): Promise<void> {
  const kept = keptIds(options.keep);
  const checked = [...new Set(ids ?? [])].filter((id): id is string => !!id && !kept.has(id));
  if (!checked.length) return;
  if (await model.count({ where: { id: { in: checked }, [parent]: archivedWhere(true) } })) throw archivedError(options.field);
}

/**
 * Values accepted even if archived.
 * @param {ChosenOptions['keep']} keep Values already there. Optional.
 * @returns {Set<string>} Their ids.
 */
export function keptIds(keep: ChosenOptions['keep']): Set<string> {
  return new Set((typeof keep === 'string' ? [keep] : (keep ?? [])).filter((id): id is string => Boolean(id)));
}

/**
 * Error refusing an archived element (one message), under a field when one is given, after the name of the element
 * when it is not the one the user acts on (« Catégorie « Fruits » : Élément archivé… »).
 * @param {string} [field] Field of the input. Optional. Default = a toast.
 * @param {string} [named] Name of the element refused. Optional. Default = the message alone.
 * @returns {GraphQLError} BAD_USER_INPUT error.
 */
export function archivedError(field?: string, named?: string): GraphQLError {
  const message = named ? `${named} : ${ARCHIVED_MESSAGE}` : ARCHIVED_MESSAGE;
  return field ? fieldError(field, message) : clientError('BAD_USER_INPUT', message);
}

/**
 * Refuses a change of an element already loaded when it is archived (BAD_USER_INPUT « Élément archivé… »).
 * @param {{ archivedAt: Date | null }} record Element (or its parent that locks it).
 * @param {string} [field] Field of the input it was chosen in: the error shows under it. Optional. Default = a toast.
 * @param {string} [named] Name of the element, before the message, when it is not the one the user acts on (a sub-category reached by a merge). Optional. Default = the message alone.
 * @returns {void}
 */
export function refuseArchived(record: { archivedAt: Date | null }, field?: string, named?: string): void {
  // eslint-disable-next-line no-restricted-syntax -- refuseArchived itself.
  if (record.archivedAt) throw archivedError(field, named);
}

/**
 * Refuses an archived element of another workspace (BAD_USER_INPUT « Ce calendrier est archivé. »…): it cannot be
 * restored from here, unlike `refuseArchived`.
 * @param {{ archivedAt: Date | null }} record Element of another workspace, already loaded.
 * @param {keyof typeof FOREIGN_ARCHIVED_MESSAGES} what What it is (its message).
 * @returns {void}
 */
export function refuseForeignArchived(record: { archivedAt: Date | null }, what: keyof typeof FOREIGN_ARCHIVED_MESSAGES): void {
  // eslint-disable-next-line no-restricted-syntax -- refuseForeignArchived itself: not restored from here.
  if (record.archivedAt) throw clientError('BAD_USER_INPUT', FOREIGN_ARCHIVED_MESSAGES[what]);
}

/**
 * Whole record that can be changed, found by id: NOT_FOUND « X introuvable. », or BAD_USER_INPUT « Élément archivé… » when it is archived (read only).
 * @param {FindRecordDelegate<T>} model Model delegate (`prisma.list`…).
 * @param {string} id Record id.
 * @param {string} what Human-readable name of the record ("Liste", "Liste d’achats"…).
 * @returns {Promise<T>} Record.
 */
export async function findActive<T extends { archivedAt: Date | null }>(model: FindRecordDelegate<T>, id: string, what: string): Promise<T> {
  const record = await findOrNotFound(model, id, what);
  await refuseArchivedTreeItem(model, record);
  return record;
}

/** An element that may be a draft under a parent (a task, a routine). */
interface MaybeDraftUnder {
  archivedAt: Date | null;
  draft?: boolean;
  parentId?: string | null;
}

/**
 * Refuses a change of an element already loaded when it is archived, or when it is a draft read only through an
 * archived ancestor (BAD_USER_INPUT « Élément archivé… »): archiving a task or a routine leaves its drafts out, read
 * only through it until it is restored. Only drafts are looked up: every other sub-item of an archived one is archived.
 * @param {FindRecordDelegate<MaybeDraftUnder>} model Model delegate of the element and its ancestors (`prisma.task`…).
 * @param {MaybeDraftUnder} record Element.
 * @param {string} [field] Field of the input it was chosen in: the error shows under it. Optional. Default = a toast.
 * @returns {Promise<void>}
 */
export async function refuseArchivedTreeItem(model: FindRecordDelegate<MaybeDraftUnder>, record: MaybeDraftUnder, field?: string): Promise<void> {
  refuseArchived(record, field);
  let current: MaybeDraftUnder | null = record;
  while (current?.draft && current.parentId) {
    current = await model.findUnique({ where: { id: current.parentId } });
    if (current) refuseArchived(current, field);
  }
}

/** Model delegate able to tell whether records are archived (`prisma.project`, `tx.stockLocation`…). */
interface ActiveDelegate {
  findUnique(args: { where: { id: string }; select: { archivedAt: true } }): PromiseLike<{ archivedAt: Date | null } | null>;
  findMany(args: { where: { id: { in: string[] } }; select: { id: true; archivedAt: true } }): PromiseLike<{ id: string; archivedAt: Date | null }[]>;
}

/** How a chosen element is checked: as `ChosenOptions`, plus the field of the error of a missing one. */
export interface ActiveOptions extends ChosenOptions {
  /** Field the « X introuvable. » error is attached to. Optional. Default = NOT_FOUND error (a toast). */
  missingField?: string;
}

/**
 * Checks that an element exists (NOT_FOUND « X introuvable. ») and is not archived (as `assertNotArchived`), in one
 * query. Nothing is checked without id.
 * @param {Pick<ActiveDelegate, 'findUnique'>} model Model delegate (`prisma.project`…).
 * @param {string | null | undefined} id Element. Optional.
 * @param {string} what Human-readable name of the element ("Projet", "Emplacement"…).
 * @param {ActiveOptions} [options] Values kept, field of an archived value and of a missing one. Optional.
 * @returns {Promise<void>}
 */
export async function assertActive(model: Pick<ActiveDelegate, 'findUnique'>, id: string | null | undefined, what: string, options: ActiveOptions = {}): Promise<void> {
  if (!id) return;
  const record = await orNotFound(model.findUnique({ where: { id }, select: { archivedAt: true } }), what, options.missingField);
  if (!keptIds(options.keep).has(id)) refuseArchived(record, options.field);
}

/**
 * Checks that every element of a list exists and none is archived (as `assertActive`), in one query.
 * @param {Pick<ActiveDelegate, 'findMany'>} model Model delegate (`prisma.task`…).
 * @param {readonly string[] | null | undefined} ids Elements. Optional.
 * @param {string} what Human-readable name of an element ("Tâche", "Catégorie"…).
 * @param {ActiveOptions} [options] Values kept, field of an archived value and of a missing one. Optional.
 * @returns {Promise<string[]>} The elements, each once.
 */
export async function activeIds(model: Pick<ActiveDelegate, 'findMany'>, ids: readonly string[] | null | undefined, what: string, options: ActiveOptions = {}): Promise<string[]> {
  const unique = [...new Set(ids ?? [])];
  if (!unique.length) return unique;
  const records = await model.findMany({ where: { id: { in: unique } }, select: { id: true, archivedAt: true } });
  if (records.length !== unique.length) throw notFound(what, options.missingField);
  const kept = keptIds(options.keep);
  for (const record of records) if (!kept.has(record.id)) refuseArchived(record, options.field);
  return unique;
}

/** Model delegate able to find the first record of a list (`prisma.calendar`, `tx.documentStatus`…). */
interface FirstDelegate<T> {
  findFirst(args: { where: object; orderBy: typeof BY_POSITION }): PromiseLike<T | null>;
}

/**
 * First record of a list in its manual order that is not archived, else the first one (archived), else none.
 * @param {FirstDelegate} model Model delegate.
 * @param {object} [where] The list: its scope. Optional. Default = every record.
 * @returns {Promise<T | null>} Record.
 */
export async function firstActive<T>(model: FirstDelegate<T>, where: object = {}): Promise<T | null> {
  return (await model.findFirst({ where: { ...where, archivedAt: null }, orderBy: BY_POSITION })) ?? model.findFirst({ where, orderBy: BY_POSITION });
}

/**
 * Whether an element is already in the archived state asked (archiving or restoring it then changes nothing).
 * @param {{ archivedAt: Date | null }} record Element.
 * @param {boolean} archived State asked: archived (else active).
 * @returns {boolean} Already so.
 */
export function isArchivedAs(record: { archivedAt: Date | null }, archived: boolean): boolean {
  return (record.archivedAt !== null) === archived;
}

/** Rows archived or restored along with a parent: those it touches (`where`), and what it writes on them (`data`). */
export interface AlongArchive {
  where: { archivedAt: null } | { archivedByCascade: true };
  data: { archivedAt: Date; archivedByCascade: true } | { archivedAt: null; archivedByCascade: false };
}

/**
 * Archiving along with a parent (`archivedByCascade`) of its active rows, or restoring those archived along with it
 * (not those archived on their own): each domain writes its own rows with it.
 * @param {boolean} archived Archives (else restores).
 * @param {Date} now Date of the archive.
 * @returns {AlongArchive} Rows touched and data written.
 */
export function archivedAlong(archived: boolean, now: Date): AlongArchive {
  return archived ? { where: { archivedAt: null }, data: { archivedAt: now, archivedByCascade: true } } : { where: { archivedByCascade: true }, data: { archivedAt: null, archivedByCascade: false } };
}

/**
 * Writes of the rows of a model archived in cascade (tasks, projects, routines, with `archivedByCascade`), given by
 * the domain that owns them: the engine below decides which rows and what they get.
 */
export interface CascadeRows<T> {
  /** Writes the rows matching `where`. */
  writeMany(where: Record<string, unknown>, data: Record<string, unknown>): Prisma.PrismaPromise<unknown>;
  /** Writes one row, given back. */
  writeOne(id: string, data: Record<string, unknown>): Prisma.PrismaPromise<T>;
}

/** What a change of state in cascade touches, besides the element itself. */
export interface Cascade {
  /** Elements under it: given the state with it (those without it), cleared with it (those given it along). */
  descendantIds: readonly string[];
  /** Elements under it left out when it takes the state (archiving leaves out the drafts, a draft the archived ones). Optional. Default = none. */
  skip?: Record<string, unknown>;
  /** Its archived ancestors, restored alone with it. Optional. Default = none. */
  ancestorIds?: readonly string[];
  /** Other elements archived along with a restored ancestor (the sub-items of the ancestors are), which then stay archived on their own. Optional. */
  alongWith?: readonly Record<string, unknown>[];
  /** Other writes of a restore, in the same transaction, after the element. Optional. */
  restoreAlso?: readonly Prisma.PrismaPromise<unknown>[];
  /**
   * Data also written on the rows cleared of the state: the element, its sub-elements given it along, and those of its
   * ancestors given (restored under a draft: drafts along with it, `data`; its ancestors under the draft, `ancestorIds`).
   * Optional. Default = none.
   */
  clearedAs?: { data: Record<string, unknown>; ancestorIds: readonly string[] };
}

/**
 * A state an element takes with its sub-elements (archived, draft): the rows without it, what gives it, what clears
 * it, and the flag of the rows given it along with their parent.
 */
export interface TreeState {
  /** Rows without the state (Prisma `where`). */
  without: Record<string, unknown>;
  /** Data giving the state. */
  given: Record<string, unknown>;
  /** Data clearing it. */
  cleared: Record<string, unknown>;
  /** Column telling a row given the state along with its parent. */
  byCascade: 'archivedByCascade' | 'draftByCascade';
}

/**
 * The archived state, archiving at a date.
 * @param {Date} now Date of the archive.
 * @returns {TreeState} State.
 */
const archivedState = (now: Date): TreeState => ({ without: { archivedAt: null }, given: { archivedAt: now }, cleared: { archivedAt: null }, byCascade: 'archivedByCascade' });

/**
 * Gives an element a state with its sub-elements without it (`byCascade` set on them), or clears it with the
 * sub-elements given it along and its ancestors given (alone: their other sub-elements given it along then keep it on
 * their own), in one transaction.
 * @param {CascadeRows<T>} items Writes of the rows of its model (with the `byCascade` column), given by its domain.
 * @param {TreeState} state State.
 * @param {string} id Element.
 * @param {boolean} set Gives the state (else clears it).
 * @param {Cascade} cascade Elements touched.
 * @returns {Promise<T>} Updated element.
 */
export async function cascadeState<T>(items: CascadeRows<T>, state: TreeState, id: string, set: boolean, cascade: Cascade): Promise<T> {
  const descendantIds = [...cascade.descendantIds];
  const ancestorIds = [...(cascade.ancestorIds ?? [])];
  const { byCascade } = state;
  const base = { ...state.cleared, [byCascade]: false };
  const cleared = { ...base, ...cascade.clearedAs?.data };
  const alongAncestors = new Set(cascade.clearedAs?.ancestorIds ?? []);
  if (set) {
    const [, updated] = await prisma.$transaction([
      items.writeMany({ id: { in: descendantIds }, ...state.without, ...cascade.skip }, { ...state.given, [byCascade]: true }),
      items.writeOne(id, { ...state.given, [byCascade]: false }),
    ]);
    return updated;
  }
  const [, , , , updated] = await prisma.$transaction([
    items.writeMany({ id: { in: descendantIds }, [byCascade]: true }, cleared),
    items.writeMany({ id: { in: ancestorIds.filter((ancestorId) => !alongAncestors.has(ancestorId)) } }, base),
    items.writeMany({ id: { in: [...alongAncestors] } }, cleared),
    items.writeMany({ [byCascade]: true, id: { notIn: [id, ...descendantIds] }, OR: [{ parentId: { in: ancestorIds } }, ...(cascade.alongWith ?? [])] }, { [byCascade]: false }),
    items.writeOne(id, cleared),
    ...(cascade.restoreAlso ?? []),
  ]);
  return updated as T;
}

/**
 * Archives an element with its active sub-elements, or restores it with the sub-elements archived along and its
 * archived ancestors (alone: their other sub-elements archived along then stay archived on their own), in one transaction.
 * @param {CascadeRows<T>} items Writes of the rows of its model (with `archivedByCascade`), given by its domain.
 * @param {string} id Element.
 * @param {boolean} archived Archives (else restores).
 * @param {Cascade} cascade Elements touched.
 * @returns {Promise<T>} Updated element.
 */
export function cascadeArchive<T>(items: CascadeRows<T>, id: string, archived: boolean, cascade: Cascade): Promise<T> {
  return cascadeState(items, archivedState(new Date()), id, archived, cascade);
}

/** An item of a tree that can be a draft (a task, a routine). */
export interface TreeItem {
  id: string;
  parentId: string | null;
  archivedAt: Date | null;
  draft: boolean;
}

/** What the trees with drafts (tasks, routines) have in common, to read them. */
export interface TreeDelegate<T> {
  findUnique(args: { where: { id: string } }): PromiseLike<T | null>;
  findMany(args: { select: { id: true; parentId: true; archivedAt: true; draft: true; archivedByCascade?: true } }): PromiseLike<(TreeItem & { archivedByCascade?: boolean })[]>;
}

/**
 * Whether the nearest ancestor not archived of an item of a tree (task, routine) is a draft: an active item there
 * would be active under a draft.
 * @param {ReadonlyMap<string, TreeItem>} byId Items of the tree, by id.
 * @param {string | null} parentId Parent of the item.
 * @returns {boolean} Under a draft.
 */
export function isUnderDraft(byId: ReadonlyMap<string, TreeItem>, parentId: string | null): boolean {
  let parent = parentId ? byId.get(parentId) : undefined;
  while (parent?.archivedAt) parent = parent.parentId ? byId.get(parent.parentId) : undefined;
  return parent?.draft ?? false;
}

/**
 * Refuses an item of a tree (task, routine) whose nearest ancestor not archived is a draft (BAD_USER_INPUT
 * `DRAFT_PARENT_MESSAGE`, `isUnderDraft`): it would be active under a draft.
 * @param {ReadonlyMap<string, TreeItem>} byId Items of the tree, by id.
 * @param {string | null} parentId Parent of the item.
 * @param {string} [field] Field of the error. Optional. Default = a toast.
 * @returns {void}
 */
export function refuseUnderDraft(byId: ReadonlyMap<string, TreeItem>, parentId: string | null, field?: string): void {
  if (isUnderDraft(byId, parentId)) throw field ? fieldError(field, DRAFT_PARENT_MESSAGE) : clientError('BAD_USER_INPUT', DRAFT_PARENT_MESSAGE);
}

/**
 * Archives an item of a tree (task, routine) with its active sub-items, its drafts left out (they stay drafts, read only
 * through it), or restores it with the sub-items archived along and its archived ancestors (alone: their other
 * sub-items archived along then stay archived on their own). Already in that state: nothing changes. A draft is not
 * archived (`DRAFT_ARCHIVED_MESSAGE`); restored under a draft (its nearest ancestor not archived), it is a draft along
 * with it (`draftByCascade`), with its sub-items restored and its ancestors restored under that draft (those above it
 * restored as they were), once the domain accepts them as drafts (`checkDrafted`).
 * @param {'task' | 'routine'} model Prisma model (with `parentId`, `archivedByCascade` and `draft`), read here.
 * @param {CascadeRows<T>} rows Writes of its rows, given by its domain.
 * @param {string} id Item.
 * @param {boolean} archived Archives (else restores).
 * @param {string} what Human-readable name of the item (« Tâche », « Routine »), for « X introuvable. ».
 * @param {(ids: string[]) => Promise<void>} [checkDrafted] Check of the domain on the rows restored as drafts (refuses those that are never drafts). Optional. Default = none.
 * @returns {Promise<T>} Item.
 */
export async function archiveTree<T extends { archivedAt: Date | null; draft: boolean }>(
  model: 'task' | 'routine',
  rows: CascadeRows<T>,
  id: string,
  archived: boolean,
  what: string,
  checkDrafted?: (ids: string[]) => Promise<void>,
): Promise<T> {
  const items = modelDelegate<TreeDelegate<T>>(model);
  const item = await findOrNotFound(items, id, what);
  if (isArchivedAs(item, archived)) return item;
  if (archived && item.draft) throw clientError('BAD_USER_INPUT', DRAFT_ARCHIVED_MESSAGE);
  const all = await items.findMany({ select: { id: true, parentId: true, archivedAt: true, draft: true, archivedByCascade: true } });
  const byId = mapById(all);
  const descendantIds = [...subtreeOf(all, id, false)];
  const ancestors = ancestorsOf(byId, id);
  const ancestorIds = ancestors.filter((ancestor) => ancestor.archivedAt).map((ancestor) => ancestor.id);
  // Restored under a draft (its nearest ancestor not archived): a draft along with it, as its sub-items restored and its
  // ancestors under that draft.
  const nearest = ancestors.findIndex((ancestor) => !ancestor.archivedAt);
  if (archived || nearest === -1 || !ancestors[nearest].draft) return cascadeArchive<T>(rows, id, archived, { descendantIds, ancestorIds, skip: NOT_DRAFT });
  const under = ancestors.slice(0, nearest).map((ancestor) => ancestor.id);
  // Its sub-items archived along with it, not past one archived on its own (which stays archived with its own).
  const restored = archivedAlongUnder(all, id);
  await checkDrafted?.([id, ...under, ...restored]);
  return cascadeArchive<T>(rows, id, archived, { descendantIds: restored, ancestorIds, skip: NOT_DRAFT, clearedAs: { data: DRAFTED_ALONG, ancestorIds: under } });
}

/**
 * Sub-items archived along with an item: those reached from it through sub-items archived along
 * (`archivedByCascade`), not past one archived on its own.
 * @param {readonly (TreeItem & { archivedByCascade?: boolean })[]} all Items of the tree.
 * @param {string} id Item.
 * @returns {string[]} Sub-items.
 */
function archivedAlongUnder(all: readonly (TreeItem & { archivedByCascade?: boolean })[], id: string): string[] {
  const children = groupBy(all, (item) => item.parentId ?? '');
  const along: string[] = [];
  for (const queue = [id]; queue.length; ) {
    for (const item of children.get(queue.shift()!) ?? []) {
      if (!item.archivedByCascade) continue;
      along.push(item.id);
      queue.push(item.id);
    }
  }
  return along;
}

/**
 * Day an item with occurrences (a routine, an event) was archived, Paris time: its occurrences started
 * before that day stay, archived (read only), even those ending on or after it; none starting on or after it.
 * Restored, it has them all again. Null when not archived.
 * @param {{ archivedAt?: Date | null }} item Item.
 * @returns {string | null} Day (YYYY-MM-DD).
 */
export const archivedOn = (item: { archivedAt?: Date | null }): string | null => (item.archivedAt ? dayIn(item.archivedAt, PARIS) : null);
