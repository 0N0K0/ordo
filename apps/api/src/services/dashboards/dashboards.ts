import { type ChartConfig, chartConfigSchema, chartLabelSchema, dashboardLabelSchema } from '@ordo/shared';
import { prisma } from '../../db';
import type { Dashboard, DashboardChart, Prisma } from '../../generated/prisma/client';
import { orNotFound, parseInput } from '../../graphql/errors';
import { atPosition, BY_POSITION, moveInList, nextPositionIn } from '../core/ordering';
import { deleteOrNotFound } from '../core/lookup';
import { activeIds, assertActive, refuseArchived, archivedRows, type ArchiveWrites } from '../core/archive';
import { requirePro } from '../workspaces/current-workspace';
import { toJson } from '../core/json';

/** What locks a dashboard: itself, and its project (a dashboard of an archived project is read only with it). */
const LOCKS = { archivedAt: true, project: { select: { archivedAt: true } } } as const;

/**
 * Refuses a change of a dashboard archived, or of an archived project (« Élément archivé… »).
 * @param {{ archivedAt: Date | null, project: { archivedAt: Date | null } | null }} dashboard Dashboard, with its project.
 * @returns {void}
 */
function refuseLocked(dashboard: { archivedAt: Date | null; project: { archivedAt: Date | null } | null }): void {
  refuseArchived(dashboard);
  if (dashboard.project) refuseArchived(dashboard.project);
}

/**
 * Loads a dashboard that can be changed (neither it nor its project archived) or throws.
 * @param {string} id Dashboard id.
 * @returns {Promise<Dashboard>} Dashboard.
 */
async function findWritableDashboard(id: string): Promise<Dashboard> {
  const { project, ...dashboard } = await orNotFound(prisma.dashboard.findUnique({ where: { id }, include: { project: LOCKS.project } }), 'Tableau de bord');
  refuseLocked({ ...dashboard, project });
  return dashboard;
}

/**
 * Loads a chart of a dashboard that can be changed (neither the dashboard nor its project archived) or throws.
 * @param {string} id Chart id.
 * @returns {Promise<DashboardChart>} Chart.
 */
async function findWritableChart(id: string): Promise<DashboardChart> {
  const { dashboard, ...chart } = await orNotFound(prisma.dashboardChart.findUnique({ where: { id }, include: { dashboard: { select: LOCKS } } }), 'Graphique');
  refuseLocked(dashboard);
  return chart;
}

/**
 * Creates a dashboard, global or of a project, at the end of its list.
 * @param {string} label Label.
 * @param {string | null} projectId Project, or null for a global dashboard.
 * @returns {Promise<Dashboard>} Dashboard.
 */
export async function createDashboard(label: string, projectId: string | null): Promise<Dashboard> {
  await assertActive(prisma.project, projectId, 'Projet');
  const position = await nextPositionIn('dashboard', { projectId });
  return prisma.dashboard.create({ data: { label: parseInput(dashboardLabelSchema, label), projectId, position } });
}

/**
 * Renames a dashboard.
 * @param {string} id Dashboard id.
 * @param {string} label Label.
 * @returns {Promise<Dashboard>} Dashboard.
 */
export async function renameDashboard(id: string, label: string): Promise<Dashboard> {
  await findWritableDashboard(id);
  return prisma.dashboard.update({ where: { id }, data: { label: parseInput(dashboardLabelSchema, label) } });
}

/**
 * Deletes a dashboard with its charts, even archived; refused for a dashboard of an archived project (read only with it).
 * @param {string} id Dashboard id.
 * @returns {Promise<void>}
 */
export async function deleteDashboard(id: string): Promise<void> {
  const dashboard = await prisma.dashboard.findUnique({ where: { id }, select: { project: LOCKS.project } });
  if (dashboard?.project) refuseArchived(dashboard.project);
  await deleteOrNotFound(prisma.dashboard.deleteMany({ where: { id } }), 'Tableau de bord');
}

/**
 * Moves a dashboard among those of its scope.
 * @param {string} id Dashboard id.
 * @param {number} index Target index.
 * @returns {Promise<void>}
 */
export async function moveDashboard(id: string, index: number): Promise<void> {
  const dashboard = await findWritableDashboard(id);
  await moveInList('dashboard', (item, position) => prisma.dashboard.update(atPosition(item, position)), id, index, { projectId: dashboard.projectId });
}

export interface ChartInput {
  label: string;
  /** Validated against the shared chart schema. */
  config?: unknown;
  wide: boolean;
}

/** Columns of a chart as written. */
interface ChartData {
  label: string;
  config: Prisma.InputJsonValue;
  wide: boolean;
}

/** Rows a chart configuration points to, by model (the main data set and the others). */
interface ChartRefs {
  sprints: string[];
  clients: string[];
  statuses: string[];
  accounts: string[];
  categories: string[];
  /** Whether a data set is drawn from the invoicing (« Facturation »). */
  documents: boolean;
}

/**
 * Rows a chart configuration points to: its sprint (burndown), the clients and tracking statuses of its invoicing
 * filters, the accounts and categories of its treasury filters, of every data set.
 * @param {ChartConfig | null} config Configuration (none: a new chart).
 * @returns {ChartRefs} Its references.
 */
function chartRefs(config: ChartConfig | null): ChartRefs {
  const sets = config ? [config, ...config.datasets] : [];
  return {
    sprints: config?.sprintId ? [config.sprintId] : [],
    clients: sets.flatMap((set) => set.documents.clientIds),
    statuses: sets.flatMap((set) => set.documents.statusIds),
    accounts: sets.flatMap((set) => set.treasury.accountIds),
    categories: sets.flatMap((set) => [...set.treasury.categories, ...(set.treasury.detailCategoryId ? [set.treasury.detailCategoryId] : [])]),
    documents: sets.some((set) => set.source === 'documents'),
  };
}

/**
 * Refuses what a chart configuration newly points to (those it had stay valid, even archived or gone): a sprint,
 * client, tracking status, account or category that does not exist (« X introuvable. ») or is archived, and the
 * invoicing source in a personal workspace.
 * @param {ChartConfig} config Configuration given.
 * @param {ChartConfig | null} current Configuration it had (none: a new chart).
 * @returns {Promise<void>}
 */
async function assertChartRefs(config: ChartConfig, current: ChartConfig | null): Promise<void> {
  const next = chartRefs(config);
  const kept = chartRefs(current);
  if (next.documents && !kept.documents) requirePro('facturation');
  /**
   * Values given that it did not have.
   * @param {keyof Omit<ChartRefs, 'documents'>} key References.
   * @returns {string[]} New ones.
   */
  const added = (key: keyof Omit<ChartRefs, 'documents'>) => next[key].filter((id) => !kept[key].includes(id));
  const options = { field: 'config', missingField: 'config' };
  await activeIds(prisma.sprint, added('sprints'), 'Sprint', options);
  await activeIds(prisma.client, added('clients'), 'Client', options);
  await activeIds(prisma.documentStatus, added('statuses'), 'Statut', options);
  await activeIds(prisma.treasuryAccount, added('accounts'), 'Compte', options);
  await activeIds(prisma.treasuryCategory, added('categories'), 'Catégorie', options);
}

/**
 * Validated data of a chart, or of the fields of it given (`undefined`: left out): its title and configuration
 * checked by their schemas (what the configuration newly points to checked, `assertChartRefs`), the configuration
 * stored with the defaults of its schema.
 * @param {Partial<ChartInput>} input Chart, or fields of it.
 * @param {unknown} [current] Configuration the chart has (its references stay valid). Optional. Default = a new chart.
 * @returns {Promise<object>} Prisma data.
 */
async function chartData(input: ChartInput, current?: unknown): Promise<ChartData>;
async function chartData(input: Partial<ChartInput>, current?: unknown): Promise<Partial<ChartData>>;
async function chartData({ label, config, wide }: Partial<ChartInput>, current?: unknown): Promise<Partial<ChartData>> {
  const parsed = config === undefined ? undefined : parseInput(chartConfigSchema, config);
  if (parsed) await assertChartRefs(parsed, chartConfigSchema.safeParse(current).data ?? null);
  return {
    ...(label !== undefined && { label: parseInput(chartLabelSchema, label) }),
    ...(parsed && { config: toJson(parsed) }),
    ...(wide !== undefined && { wide }),
  };
}

/**
 * Adds a chart at the end of a dashboard.
 * @param {string} dashboardId Dashboard.
 * @param {ChartInput} input Chart.
 * @param {unknown} [copyOf] Configuration of the chart copied (its references stay valid). Optional. Default = a new chart.
 * @returns {Promise<DashboardChart>} Chart.
 */
export async function createChart(dashboardId: string, input: ChartInput, copyOf?: unknown): Promise<DashboardChart> {
  await findWritableDashboard(dashboardId);
  const data = await chartData(input, copyOf);
  const position = await nextPositionIn('dashboardChart', { dashboardId });
  return prisma.dashboardChart.create({ data: { ...data, dashboardId, position } });
}

/**
 * Changes some fields of a chart (`undefined`: unchanged): its title, configuration and width are each checked alone
 * (no rule ties them), and only those given written.
 * @param {string} id Chart id.
 * @param {Partial<ChartInput>} changes Fields given.
 * @returns {Promise<DashboardChart>} Chart.
 */
export async function updateChart(id: string, changes: Partial<ChartInput>): Promise<DashboardChart> {
  const chart = await findWritableChart(id);
  return prisma.dashboardChart.update({ where: { id }, data: await chartData(changes, chart.config) });
}

/**
 * Copies a chart right after it.
 * @param {string} id Chart id.
 * @returns {Promise<DashboardChart>} Copy.
 */
export async function duplicateChart(id: string): Promise<DashboardChart> {
  const chart = await findWritableChart(id);
  const copy = await createChart(chart.dashboardId, { label: chart.label, config: chart.config, wide: chart.wide }, chart.config);
  const siblings = await prisma.dashboardChart.findMany({ where: { dashboardId: chart.dashboardId }, orderBy: BY_POSITION, select: { id: true } });
  await moveChart(copy.id, siblings.findIndex((item) => item.id === id) + 1);
  return copy;
}

/**
 * Deletes a chart.
 * @param {string} id Chart id.
 * @returns {Promise<void>}
 */
export async function deleteChart(id: string): Promise<void> {
  await findWritableChart(id);
  await prisma.dashboardChart.delete({ where: { id } });
}

/**
 * Moves a chart in its dashboard.
 * @param {string} id Chart id.
 * @param {number} index Target index.
 * @returns {Promise<void>}
 */
export async function moveChart(id: string, index: number): Promise<void> {
  const chart = await findWritableChart(id);
  await moveInList('dashboardChart', (item, position) => prisma.dashboardChart.update(atPosition(item, position)), id, index, { dashboardId: chart.dashboardId });
}

/**
 * Moves a chart to the end of another dashboard: a given one, or the first one of a project (or of the general
 * dashboards when no project), created when there is none. Its data then follow the scope of that dashboard.
 * @param {string} id Chart id.
 * @param {{ dashboardId: string | null, projectId: string | null }} target Dashboard, or project of the dashboard.
 * @returns {Promise<Dashboard>} Dashboard the chart is now on.
 */
export async function transferChart(id: string, target: { dashboardId: string | null; projectId: string | null }): Promise<Dashboard> {
  const chart = await findWritableChart(id);
  let dashboard: Dashboard | null;
  if (target.dashboardId) dashboard = await findWritableDashboard(target.dashboardId);
  else {
    await assertActive(prisma.project, target.projectId, 'Projet');
    // An archived dashboard takes no chart.
    dashboard = (await prisma.dashboard.findFirst({ where: { projectId: target.projectId, archivedAt: null }, orderBy: BY_POSITION })) ?? (await createDashboard('Tableau de bord', target.projectId));
  }
  if (dashboard.id === chart.dashboardId) return dashboard;
  const position = await nextPositionIn('dashboardChart', { dashboardId: dashboard.id });
  await prisma.dashboardChart.update({ where: { id }, data: { dashboardId: dashboard.id, position } });
  return dashboard;
}

/** Writes of the archive of the elements of the dashboards archived through the generic mutation (`setArchived`). */
export const DASHBOARDS_ARCHIVE_WRITES = {
  DASHBOARD: (ids, archivedAt) => prisma.dashboard.updateMany(archivedRows(ids, archivedAt)),
} satisfies Partial<ArchiveWrites>;
