import { parseCookie } from 'cookie';
import { addSharedContexts } from '../treasury/treasury-contexts';
import type { NextFunction, Request, Response } from 'express';
import {
  DEFAULT_SHOPPING_UNITS,
  readTableColumnDefaults,
  storedTableColumnDefaults,
  TABLE_COLUMN_DEFAULTS_MAX,
  tableColumnDefaultsSchema,
  tableKeySchema,
  weekSpanSchema,
  type TableColumnDefaults,
  type WeekSpan,
  workspaceLabelSchema,
} from '@ordo/shared';
import { z } from 'zod';
import { inTransaction, prisma, unscopedPrisma } from '../../db';
import { BY_POSITION, nextPositionIn, saveSiblingOrder } from '../core/ordering';
import { Prisma, type NotificationSource, type Workspace, type WorkspaceKind } from '../../generated/prisma/client';
import { clientError, notFound, parseInput } from '../../graphql/errors';
import { assertExists, findOrNotFound } from '../core/lookup';
import { checkedPatch, givenColumns } from '../core/patch';
import { currentWorkspace, currentWorkspaceId, hasWorkspace, runInWorkspace } from '../../workspace-context';
import { currentWorkspaceFields } from './current-workspace';
import { toJson } from '../core/json';
import { resolveCalendarId } from '../calendar/calendars';
import { freeHandle } from '../projects/contributors';
import { ensureDocumentStatuses } from '../accounting/document-statuses';
import { getSession } from '../../auth/session';

/** Cookie (and header) naming the workspace the app shows. */
const WORKSPACE_COOKIE = 'ordo_workspace';
const WORKSPACE_HEADER = 'x-ordo-workspace';

const workspaceInputSchema = z.object({
  label: workspaceLabelSchema,
  kind: z.enum(['PRO', 'PERSO']),
});

/**
 * Workspaces, in the order of the switcher.
 * @returns {Promise<Workspace[]>} Workspaces.
 */
export function listWorkspaces(): Promise<Workspace[]> {
  return unscopedPrisma.workspace.findMany({ orderBy: BY_POSITION });
}

/**
 * Workspace a request asks for (header, then cookie), or the first one. When there is none, a « Pro » one is created
 * (`ensureWorkspace`), for a signed-in user only: an anonymous request gets none.
 * @param {Request} req Request.
 * @param {Response} res Response (the session read may refresh its cookie).
 * @returns {Promise<Workspace | null>} Workspace, null for an anonymous request when there is none.
 */
async function requestedWorkspace(req: Request, res: Response): Promise<Workspace | null> {
  const header = req.headers[WORKSPACE_HEADER];
  const wanted = (typeof header === 'string' && header) || parseCookie(req.headers.cookie ?? '')[WORKSPACE_COOKIE];
  const found = wanted ? await unscopedPrisma.workspace.findUnique({ where: { id: wanted } }) : null;
  if (found) return found;
  const first = await unscopedPrisma.workspace.findFirst({ orderBy: BY_POSITION });
  if (first) return first;
  return (await getSession(req, res)) ? ensureWorkspace() : null;
}

/**
 * Express middleware: the rest of the request works in the workspace it asks for; outside any workspace when there
 * is none and the request is anonymous (it reaches only what needs no session: the rest refuses it).
 * @param {Request} req Request.
 * @param {Response} res Response.
 * @param {NextFunction} next Next handler.
 * @returns {Promise<void>}
 */
export async function workspaceMiddleware(req: Request, res: Response, next: NextFunction): Promise<void> {
  const workspace = await requestedWorkspace(req, res);
  if (workspace) runInWorkspace(workspace, next);
  else next();
}

/**
 * Runs a job in every workspace, one after the other (an error in one does not stop the others).
 * @param {(workspace: Workspace) => Promise<unknown>} job Job.
 * @returns {Promise<void>}
 */
export async function forEachWorkspace(job: (workspace: Workspace) => Promise<unknown>): Promise<void> {
  const workspaces = await unscopedPrisma.workspace.findMany({ orderBy: BY_POSITION });
  for (const workspace of workspaces) {
    try {
      await runInWorkspace(workspace, () => job(workspace));
    } catch (error) {
      console.error(`Workspace « ${workspace.label} »:`, error);
    }
  }
}

/**
 * Runs a background job a while after the start, then at an interval (Node timers, no cron); a run still going when
 * the next one is due makes it skip; a failure is logged, the next run comes anyway.
 * @param {string} label What fails, in the log (« Envois programmés »).
 * @param {() => Promise<unknown>} job Job.
 * @param {{ delay: number, interval: number }} timing First run (ms after the start), interval (ms).
 * @returns {void}
 */
export function scheduleJob(label: string, job: () => Promise<unknown>, { delay, interval }: { delay: number; interval: number }): void {
  let running = false;
  const run = () => {
    if (running) return;
    running = true;
    void job()
      .catch((error: unknown) => console.warn(`${label} en échec.`, error))
      .finally(() => {
        running = false;
      });
  };
  setTimeout(run, delay);
  setInterval(run, interval);
}

/**
 * Runs a background job in every workspace a while after the start, then at an interval (`scheduleJob`).
 * @param {string} label What fails, in the log (« Envois programmés »).
 * @param {(workspace: Workspace) => Promise<unknown>} job Job, run in each workspace.
 * @param {{ delay: number, interval: number }} timing First run (ms after the start), interval (ms).
 * @returns {void}
 */
export function schedulePerWorkspace(label: string, job: (workspace: Workspace) => Promise<unknown>, timing: { delay: number; interval: number }): void {
  scheduleJob(label, () => forEachWorkspace(job), timing);
}

/**
 * Refuses an action a personal workspace does not have (invoicing, clients, company).
 * @param {string} what What is refused ("facturation"…).
 * @returns {void}
 */
export function requirePro(what: string): void {
  if (currentWorkspace().kind !== 'PRO') throw clientError('BAD_USER_INPUT', `Indisponible dans un espace personnel (${what}).`);
}

/**
 * Contributor profile ("Moi") of a user in the current workspace; none outside any workspace.
 * @param {string} userId User.
 * @returns {Promise<string | null>} Contributor id, null when there is none.
 */
export async function meContributorId(userId: string): Promise<string | null> {
  // Outside any workspace (an anonymous request when the app has none yet): no profile.
  if (!hasWorkspace()) return null;
  return (await prisma.contributor.findFirst({ where: { userId }, select: { id: true } }))?.id ?? null;
}

/**
 * Gives a user a contributor profile ("Moi") in the current workspace when they have none.
 * @param {{ id: string, username: string }} user User.
 * @returns {Promise<void>}
 */
export async function ensureMeContributor(user: { id: string; username: string }): Promise<void> {
  if (await meContributorId(user.id)) return;
  const handle = await freeHandle(user.username, { fallback: 'moi', suffix: 'moi' });
  await prisma.contributor.create({ data: { name: user.username, handle, userId: user.id } });
}

/**
 * Settings a workspace starts with: the "Moi" of every user, a calendar, and the tracking statuses of a
 * professional one.
 * @param {Workspace} workspace Workspace.
 * @returns {Promise<void>}
 */
async function setUpWorkspace(workspace: Workspace): Promise<void> {
  await runInWorkspace(workspace, async () => {
    for (const user of await unscopedPrisma.user.findMany({ select: { id: true, username: true } })) await ensureMeContributor(user);
    await resolveCalendarId();
    // Every category of the tracking gets a status, those already there kept.
    if (workspace.kind === 'PRO') await ensureDocumentStatuses();
    // The usual units of quantity of the shopping products.
    if (!(await prisma.shoppingUnit.count())) await prisma.shoppingUnit.createMany({ data: DEFAULT_SHOPPING_UNITS.map((label, position) => ({ label, position })) });
  });
}

/** Key of the database lock taken by the creation of a workspace (`pg_advisory_xact_lock`): one at a time. */
const WORKSPACE_CREATION_LOCK = 7_301_001;

/**
 * Takes the lock of the creation of a workspace until the end of the current transaction (`inTransaction`): another
 * creation, from any process, waits for it.
 * @returns {Promise<void>}
 */
async function lockWorkspaceCreation(): Promise<void> {
  await prisma.$executeRaw`SELECT pg_advisory_xact_lock(${WORKSPACE_CREATION_LOCK})`;
}

/**
 * Creates a workspace, last of the switcher, and sets it up; to run in a transaction holding the creation lock, so
 * that nobody sees it half set up. The contexts of the budget shared by the other workspaces are contexts here too.
 * @param {{ label: string, kind: WorkspaceKind }} data Label and kind, checked.
 * @returns {Promise<Workspace>} Workspace.
 */
async function newWorkspace(data: { label: string; kind: WorkspaceKind }): Promise<Workspace> {
  const workspace = await prisma.workspace.create({ data: { ...data, position: await nextPositionIn('workspace') } });
  await setUpWorkspace(workspace);
  await runInWorkspace(workspace, addSharedContexts);
  return workspace;
}

/**
 * Creates a workspace, last of the switcher, set up in the same transaction.
 * @param {{ label: string, kind: WorkspaceKind }} input Label and kind.
 * @returns {Promise<Workspace>} Workspace.
 */
export async function createWorkspace(input: { label: string; kind: WorkspaceKind }): Promise<Workspace> {
  const data = parseInput(workspaceInputSchema, input);
  return inTransaction(async () => {
    await lockWorkspaceCreation();
    return newWorkspace(data);
  });
}

/** The creation of the first workspace under way in this process, shared by the requests that wait for it. */
let firstWorkspaceCreation: Promise<Workspace> | null = null;

/**
 * First workspace of the switcher, a « Pro » one created and set up as any new workspace when the app has none.
 * Concurrent calls share one creation (in this process), and the creation lock with a read again under it keeps
 * other processes from making a second one.
 * @returns {Promise<Workspace>} Workspace.
 */
export function ensureWorkspace(): Promise<Workspace> {
  firstWorkspaceCreation ??= inTransaction(async () => {
    await lockWorkspaceCreation();
    return (await prisma.workspace.findFirst({ orderBy: BY_POSITION })) ?? newWorkspace({ label: 'Pro', kind: 'PRO' });
  }).finally(() => {
    firstWorkspaceCreation = null;
  });
  return firstWorkspaceCreation;
}

/**
 * What a professional workspace holds that a personal one refuses, as the refusal names it: clients, invoicing
 * documents (imported ones included), catalogue items, a company profile (named, or with a logo: the empty one made
 * on first reading does not count).
 * @param {Workspace} workspace Workspace.
 * @returns {Promise<string[]>} What it holds, in that order (none: it may become personal).
 */
async function professionalData(workspace: Workspace): Promise<string[]> {
  return runInWorkspace(workspace, async () => {
    const [clients, documents, imported, catalogue, company] = await Promise.all([
      prisma.client.count(),
      prisma.accountingDocument.count(),
      prisma.importedDocument.count(),
      prisma.catalogItem.count(),
      prisma.companyProfile.count({ where: { OR: [{ name: { not: '' } }, { logoId: { not: null } }] } }),
    ]);
    const held: [number, string][] = [
      [clients, 'des clients'],
      [documents + imported, 'des documents de facturation'],
      [catalogue, 'des articles du catalogue'],
      [company, 'une fiche société'],
    ];
    return held.filter(([count]) => count > 0).map(([, what]) => what);
  });
}

/**
 * Renames a workspace or changes its kind (`undefined`: unchanged), checked as the whole workspace; only the fields
 * given are written. It only becomes personal without clients, invoicing documents, catalogue items nor company
 * profile; a kind really changed sets it up as a new one of that kind.
 * @param {string} id Workspace.
 * @param {Partial<{ label: string, kind: WorkspaceKind }>} changes Label and kind given.
 * @returns {Promise<Workspace>} Workspace.
 */
export async function updateWorkspace(id: string, changes: Partial<{ label: string; kind: WorkspaceKind }>): Promise<Workspace> {
  const workspace = await findOrNotFound(unscopedPrisma.workspace, id, 'Espace');
  const { values } = checkedPatch(workspaceInputSchema, { label: workspace.label, kind: workspace.kind }, changes);
  if (workspace.kind === 'PRO' && values.kind === 'PERSO') {
    const held = await professionalData(workspace);
    if (held.length) {
      const named = held.length === 1 ? held[0] : `${held.slice(0, -1).join(', ')} et ${held.at(-1)}`;
      throw clientError('BAD_USER_INPUT', `Cet espace a ${named} : il ne peut pas devenir personnel.`);
    }
  }
  const updated = await unscopedPrisma.workspace.update({ where: { id }, data: givenColumns(values, changes) });
  if (values.kind !== workspace.kind) await setUpWorkspace(updated);
  return updated;
}

/**
 * Chooses the notifications a workspace still gives while another one is open.
 * @param {string} id Workspace.
 * @param {NotificationSource[]} sources New mails (alarms and reminders always ring).
 * @returns {Promise<Workspace>} Workspace.
 */
export async function setWorkspaceNotifications(id: string, sources: NotificationSource[]): Promise<Workspace> {
  await assertExists(unscopedPrisma.workspace, id, 'Espace');
  return unscopedPrisma.workspace.update({ where: { id }, data: { notifyElsewhere: [...new Set(sources)] } });
}

/**
 * Sets the week of a workspace: its first and last days (1 = Monday … 7 = Sunday).
 * @param {string} id Workspace.
 * @param {WeekSpan} week Week.
 * @returns {Promise<Workspace>} Workspace.
 */
export async function setWorkspaceWeek(id: string, week: WeekSpan): Promise<Workspace> {
  const { start, end } = parseInput(weekSpanSchema, week);
  await assertExists(unscopedPrisma.workspace, id, 'Espace');
  return unscopedPrisma.workspace.update({ where: { id }, data: { weekStart: start, weekEnd: end } });
}

/**
 * Moves a workspace in the switcher.
 * @param {string} id Workspace.
 * @param {number} index New index.
 * @returns {Promise<void>}
 */
export async function moveWorkspace(id: string, index: number): Promise<void> {
  const ids = (await listWorkspaces()).map((workspace) => workspace.id);
  if (!ids.includes(id)) throw notFound('Espace');
  await saveSiblingOrder(ids, id, index, (item, position) => unscopedPrisma.workspace.update({ where: { id: item }, data: { position } }), unscopedPrisma);
}

/**
 * Deletes a workspace and everything in it. The last one cannot be deleted.
 * @param {string} id Workspace.
 * @returns {Promise<void>}
 */
export async function deleteWorkspace(id: string): Promise<void> {
  const workspace = await findOrNotFound(unscopedPrisma.workspace, id, 'Espace');
  if ((await unscopedPrisma.workspace.count()) <= 1) throw clientError('BAD_USER_INPUT', 'Le dernier espace ne peut pas être supprimé.');
  await runInWorkspace(workspace, () =>
    prisma.$transaction(async (tx) => {
      // Rows other rows forbid to delete go first: the cascade from the workspace takes the rest.
      await tx.treasuryAllocation.deleteMany();
      await tx.treasuryEntry.deleteMany();
      await tx.accountingDocument.updateMany({ data: { sourceId: null } });
      await tx.accountingDocument.deleteMany();
      // An account an imported document is collected on is not deleted before it.
      await tx.importedDocument.updateMany({ data: { collectionAccountId: null } });
    }),
  );
  await unscopedPrisma.workspace.delete({ where: { id } });
}

/**
 * Columns new views of a table of this workspace start with: chosen for it, else the app's.
 * @param {string} tableKey Table.
 * @returns {Promise<TableColumnDefaults>} Order and hidden columns.
 */
export async function tableColumnDefaults(tableKey: string): Promise<TableColumnDefaults> {
  const key = parseInput(tableKeySchema, tableKey);
  const workspace = await currentWorkspaceFields({ tableColumns: true });
  return readTableColumnDefaults(storedTableColumnDefaults(workspace.tableColumns)[key], key);
}

/**
 * Chooses the columns new views of a table of this workspace start with, or gives back the app's (null); those of the
 * other tables are kept.
 * @param {string} tableKey Table.
 * @param {TableColumnDefaults | null} input Order and hidden columns, or null.
 * @returns {Promise<TableColumnDefaults>} Columns now.
 */
export async function setTableColumnDefaults(tableKey: string, input: TableColumnDefaults | null): Promise<TableColumnDefaults> {
  const key = parseInput(tableKeySchema, tableKey);
  const columns = input ? parseInput(tableColumnDefaultsSchema, input) : null;
  const stored = storedTableColumnDefaults((await currentWorkspaceFields({ tableColumns: true })).tableColumns);
  if (columns) {
    if (!(key in stored) && Object.keys(stored).length >= TABLE_COLUMN_DEFAULTS_MAX) throw clientError('BAD_USER_INPUT', 'Trop de tableaux ont des colonnes par défaut.');
    stored[key] = columns;
  } else delete stored[key];
  await unscopedPrisma.workspace.update({ where: { id: currentWorkspaceId() }, data: { tableColumns: Object.keys(stored).length ? toJson(stored) : Prisma.DbNull } });
  return readTableColumnDefaults(columns, key);
}
