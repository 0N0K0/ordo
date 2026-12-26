import { addSharedContexts } from '../treasury/treasury-contexts';
import { readTableColumnDefaults, storedTableColumnDefaults, TABLE_COLUMN_DEFAULTS_MAX, tableColumnDefaultsInputSchema, tableKeySchema, weekSpanSchema, type TableColumnDefaults, type TableColumnDefaultsInput, type WeekSpan, workspaceLabelSchema, COMPANY_CARD } from '@ordo/shared';
import { z } from 'zod';
import { inTransaction, prisma, unscopedPrisma } from '../../db';
import { atPosition, BY_POSITION, nextPositionIn, saveSiblingOrder } from '../core/ordering';
import { Prisma, type NotificationSource, type Workspace, type WorkspaceKind } from '../../generated/prisma/client';
import { clientError, notFound, parseInput } from '../../graphql/errors';
import { assertExists, findOrNotFound } from '../core/lookup';
import { checkedPatch, givenColumns } from '../core/patch';
import { currentWorkspaceId, runInWorkspace } from '../../workspace-context';
import { currentWorkspaceFields } from './current-workspace';
import { toJson } from '../core/json';
import { LOCKS, lockUntilCommit } from '../core/locks';
import { resolveCalendarId } from '../calendar/calendars';
import { ensureMeContributor } from '../people/contributors';
import { ensureDocumentStatuses } from '../accounting/document-statuses';
import { deleteAllAccountingDocuments } from '../accounting/accounting-documents';
import { releaseAllCollectionAccounts } from '../accounting/imported-documents';
import { deleteAllTreasuryMoves } from '../treasury/treasury';
import { ensureDefaultShoppingUnits } from '../shopping/shopping';
import { dropBillingCharts, personalDashboardLosses, type PersonalDashboardLosses } from '../dashboards/dashboards';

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
 * Workspace a request works in: the one it asks for, or the first one. When there is none, a « Pro » one is created
 * (`ensureWorkspace`), for a signed-in user only: an anonymous request gets none.
 * @param {string | undefined} wanted Id of the workspace the request asks for (its header or its cookie), if any.
 * @param {() => Promise<boolean>} signedIn Whether the request comes from a signed-in user, asked only when the app has no workspace.
 * @returns {Promise<Workspace | null>} Workspace, null for an anonymous request when there is none.
 */
export async function requestedWorkspace(wanted: string | undefined, signedIn: () => Promise<boolean>): Promise<Workspace | null> {
  const found = wanted ? await unscopedPrisma.workspace.findUnique({ where: { id: wanted } }) : null;
  if (found) return found;
  const first = await unscopedPrisma.workspace.findFirst({ orderBy: BY_POSITION });
  if (first) return first;
  return (await signedIn()) ? ensureWorkspace() : null;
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
    await ensureDefaultShoppingUnits();
  });
}

/**
 * Takes the lock of the creation of a workspace until the end of the current transaction (`inTransaction`): another
 * creation, set-up or deletion, from any process, waits for it.
 * @returns {Promise<void>}
 */
async function lockWorkspaceCreation(): Promise<void> {
  await lockUntilCommit(prisma, LOCKS.workspaceCreation);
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
      [company, `une ${COMPANY_CARD}`],
    ];
    return held.filter(([count]) => count > 0).map(([, what]) => what);
  });
}

/**
 * Refuses a professional workspace becoming personal while it holds clients, invoicing documents, catalogue items or
 * a company profile (« Cet espace a … : il ne peut pas devenir personnel. »).
 * @param {Workspace} workspace Workspace, professional.
 * @returns {Promise<void>}
 */
async function assertCanBecomePersonal(workspace: Workspace): Promise<void> {
  const held = await professionalData(workspace);
  if (!held.length) return;
  const named = held.length === 1 ? held[0] : `${held.slice(0, -1).join(', ')} et ${held.at(-1)}`;
  throw clientError('BAD_USER_INPUT', `Cet espace a ${named} : il ne peut pas devenir personnel.`);
}

/**
 * What a professional workspace loses in becoming personal, counted for its confirmation: the invoicing taken out of
 * its dashboards (`personalDashboardLosses`); refused as the change would be (`assertCanBecomePersonal`).
 * @param {string} id Workspace.
 * @returns {Promise<PersonalDashboardLosses>} Numbers (all 0 for a personal one).
 */
export async function personalSwitchLosses(id: string): Promise<PersonalDashboardLosses> {
  const workspace = await findOrNotFound(unscopedPrisma.workspace, id, 'Espace');
  if (workspace.kind === 'PERSO') return { dashboards: 0, charts: 0, trimmedCharts: 0 };
  await assertCanBecomePersonal(workspace);
  return runInWorkspace(workspace, personalDashboardLosses);
}

/**
 * Renames a workspace or changes its kind (`undefined`: unchanged), checked as the whole workspace; only the fields
 * given are written. It only becomes personal without clients, invoicing documents, catalogue items nor company
 * profile, and then loses the invoicing of its dashboards (`dropBillingCharts`); a kind really changed sets it up as a
 * new one of that kind, in the same transaction, under the lock of the creation (two changes at once set it up once).
 * @param {string} id Workspace.
 * @param {Partial<{ label: string, kind: WorkspaceKind }>} changes Label and kind given.
 * @returns {Promise<Workspace>} Workspace.
 */
export async function updateWorkspace(id: string, changes: Partial<{ label: string; kind: WorkspaceKind }>): Promise<Workspace> {
  const workspace = await findOrNotFound(unscopedPrisma.workspace, id, 'Espace');
  const { values } = checkedPatch(workspaceInputSchema, { label: workspace.label, kind: workspace.kind }, changes);
  if (workspace.kind === 'PRO' && values.kind === 'PERSO') await assertCanBecomePersonal(workspace);
  if (values.kind === workspace.kind) return unscopedPrisma.workspace.update({ where: { id }, data: givenColumns(values, changes) });
  // Its kind changed: written and set up again under the lock, in one transaction (two changes at once set it up once).
  return inTransaction(async () => {
    await lockWorkspaceCreation();
    if (values.kind === 'PERSO') await runInWorkspace(workspace, dropBillingCharts);
    const updated = await prisma.workspace.update({ where: { id }, data: givenColumns(values, changes) });
    await setUpWorkspace(updated);
    return updated;
  });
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
  await saveSiblingOrder(ids, id, index, (item, position) => unscopedPrisma.workspace.update(atPosition(item, position)), unscopedPrisma);
}

/**
 * Deletes a workspace and everything in it, in one transaction under the lock of the creation (two deletions at once
 * never delete the last two; a failure deletes nothing). The last one cannot be deleted.
 * @param {string} id Workspace.
 * @returns {Promise<void>}
 */
export async function deleteWorkspace(id: string): Promise<void> {
  // One transaction under the lock of the creation: two deletions at once never delete the last two workspaces, and a
  // failure leaves the workspace as it was (the workspaces are read and deleted through the transaction: `prisma`).
  await inTransaction(async () => {
    await lockWorkspaceCreation();
    const workspace = await findOrNotFound(prisma.workspace, id, 'Espace');
    if ((await prisma.workspace.count()) <= 1) throw clientError('BAD_USER_INPUT', 'Le dernier espace ne peut pas être supprimé.');
    await runInWorkspace(workspace, async () => {
      // Rows other rows forbid to delete go first, each by the service of its domain: the cascade from the workspace
      // takes the rest.
      await deleteAllTreasuryMoves();
      await deleteAllAccountingDocuments();
      // An account an imported document is collected on is not deleted before it.
      await releaseAllCollectionAccounts();
    });
    await prisma.workspace.delete({ where: { id } });
  });
}

/**
 * Columns new views of a table of this workspace start with: chosen for it, else the app's.
 * @param {string} tableKey Table.
 * @returns {Promise<TableColumnDefaults>} Order, hidden and pinned columns, column of the tree.
 */
export async function tableColumnDefaults(tableKey: string): Promise<TableColumnDefaults> {
  const key = parseInput(tableKeySchema, tableKey);
  const workspace = await currentWorkspaceFields({ tableColumns: true });
  return readTableColumnDefaults(storedTableColumnDefaults(workspace.tableColumns)[key]);
}

/**
 * Chooses the columns new views of a table of this workspace start with, or gives back the app's (null); those of the
 * other tables are kept.
 * @param {string} tableKey Table.
 * @param {TableColumnDefaultsInput | null} input Order, hidden and pinned columns, column of the tree, or null.
 * @returns {Promise<TableColumnDefaults>} Columns now.
 */
export async function setTableColumnDefaults(tableKey: string, input: TableColumnDefaultsInput | null): Promise<TableColumnDefaults> {
  const key = parseInput(tableKeySchema, tableKey);
  const columns = input ? parseInput(tableColumnDefaultsInputSchema, input) : null;
  const stored = storedTableColumnDefaults((await currentWorkspaceFields({ tableColumns: true })).tableColumns);
  if (columns) {
    if (!(key in stored) && Object.keys(stored).length >= TABLE_COLUMN_DEFAULTS_MAX) throw clientError('BAD_USER_INPUT', 'Trop de tableaux ont des colonnes par défaut.');
    stored[key] = columns;
  } else delete stored[key];
  await unscopedPrisma.workspace.update({ where: { id: currentWorkspaceId() }, data: { tableColumns: Object.keys(stored).length ? toJson(stored) : Prisma.DbNull } });
  return readTableColumnDefaults(columns);
}
