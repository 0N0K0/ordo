import { type ChartConfig, chartConfigSchema, chartLabelSchema, chartWithoutSource, dashboardLabelSchema, type DashboardSection, parseChartConfig, PRO_CHART_SOURCE, SECTION_SOURCES, sectionChartIssue } from '@ordo/shared';
import { prisma } from '../../db';
import { usableCategoryIds } from '../categories/usable';
import type { Dashboard, DashboardChart, Prisma } from '../../generated/prisma/client';
import { clientError, fieldError, orNotFound, parseInput } from '../../graphql/errors';
import { atPosition, BY_POSITION, moveInList, nextPositionIn } from '../core/ordering';
import { deleteOrNotFound } from '../core/lookup';
import { activeIds, assertActive, refuseArchived, archivedRows, type ArchiveWrites } from '../core/archive';
import { requirePro } from '../workspaces/current-workspace';
import { toJson } from '../core/json';
import type { SavedFilterRows } from '../core/saved-filters';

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
 * Refuses a change of a dashboard of the accounting in a personal workspace (no invoicing there).
 * @param {DashboardSection} section Section of the dashboard.
 * @returns {void}
 */
function refuseSectionUnavailable(section: DashboardSection): void {
  if (section === 'ACCOUNTING') requirePro('facturation');
}

/**
 * Loads a dashboard that can be changed (neither it nor its project archived; an accounting one in a PRO workspace
 * only) or throws.
 * @param {string} id Dashboard id.
 * @returns {Promise<Dashboard>} Dashboard.
 */
async function findWritableDashboard(id: string): Promise<Dashboard> {
  const { project, ...dashboard } = await orNotFound(prisma.dashboard.findUnique({ where: { id }, include: { project: LOCKS.project } }), 'Tableau de bord');
  refuseLocked({ ...dashboard, project });
  refuseSectionUnavailable(dashboard.section);
  return dashboard;
}

/** Chart with the section of its dashboard (the sources it takes). */
type SectionChart = DashboardChart & { section: DashboardSection };

/**
 * Loads a chart of a dashboard that can be changed (neither the dashboard nor its project archived; an accounting
 * one in a PRO workspace only) or throws, with the section of its dashboard.
 * @param {string} id Chart id.
 * @returns {Promise<SectionChart>} Chart.
 */
async function findWritableChart(id: string): Promise<SectionChart> {
  const { dashboard, ...chart } = await orNotFound(prisma.dashboardChart.findUnique({ where: { id }, include: { dashboard: { select: { ...LOCKS, section: true } } } }), 'Graphique');
  refuseLocked(dashboard);
  refuseSectionUnavailable(dashboard.section);
  return { ...chart, section: dashboard.section };
}

/**
 * Refuses a chart whose sources (its own and those of its data sets) the section of its dashboard does not show.
 * @param {DashboardSection} section Section of the dashboard.
 * @param {Pick<ChartConfig, 'source' | 'datasets'>} config Configuration of the chart, validated.
 * @returns {void}
 */
function assertSectionTakes(section: DashboardSection, config: Pick<ChartConfig, 'source' | 'datasets'>): void {
  const issue = sectionChartIssue(section, config);
  if (issue) throw fieldError('config', issue);
}

/**
 * Siblings of a dashboard: those of its section and project (the order of its list).
 * @param {Pick<Dashboard, 'section' | 'projectId'>} dashboard Dashboard.
 * @returns {{ section: DashboardSection, projectId: string | null }} Scope of its list.
 */
const scopeOf = (dashboard: Pick<Dashboard, 'section' | 'projectId'>) => ({ section: dashboard.section, projectId: dashboard.projectId });

/**
 * Creates a dashboard at the end of its list: general (of a project, or without one), of the treasury or of the
 * accounting (never of a project; the accounting one in a PRO workspace only).
 * @param {string} label Label.
 * @param {string | null} projectId Project, or null for a dashboard without project.
 * @param {DashboardSection} [section] Section. Optional. Default = GENERAL.
 * @returns {Promise<Dashboard>} Dashboard.
 */
export async function createDashboard(label: string, projectId: string | null, section: DashboardSection = 'GENERAL'): Promise<Dashboard> {
  refuseSectionUnavailable(section);
  if (section !== 'GENERAL' && projectId) throw clientError('BAD_USER_INPUT', 'Un tableau de bord de la trésorerie ou de la facturation n’a pas de projet.');
  await assertActive(prisma.project, projectId, 'Projet');
  const position = await nextPositionIn('dashboard', { section, projectId });
  return prisma.dashboard.create({ data: { label: parseInput(dashboardLabelSchema, label), projectId, section, position } });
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
 * Moves a dashboard among those of its section and project.
 * @param {string} id Dashboard id.
 * @param {number} index Target index.
 * @returns {Promise<void>}
 */
export async function moveDashboard(id: string, index: number): Promise<void> {
  const dashboard = await findWritableDashboard(id);
  await moveInList('dashboard', (item, position) => prisma.dashboard.update(atPosition(item, position)), id, index, scopeOf(dashboard));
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
  await usableCategoryIds('TREASURY', added('categories'), options);
}

/**
 * Validated data of a chart, or of the fields of it given (`undefined`: left out): its title and configuration
 * checked by their schemas (its sources by the section of its dashboard, what the configuration newly points to by
 * `assertChartRefs`), the configuration stored with the defaults of its schema.
 * @param {Partial<ChartInput>} input Chart, or fields of it.
 * @param {DashboardSection} section Section of its dashboard.
 * @param {unknown} [current] Configuration the chart has (its references stay valid). Optional. Default = a new chart.
 * @returns {Promise<object>} Prisma data.
 */
async function chartData(input: ChartInput, section: DashboardSection, current?: unknown): Promise<ChartData>;
async function chartData(input: Partial<ChartInput>, section: DashboardSection, current?: unknown): Promise<Partial<ChartData>>;
async function chartData({ label, config, wide }: Partial<ChartInput>, section: DashboardSection, current?: unknown): Promise<Partial<ChartData>> {
  const parsed = config === undefined ? undefined : parseInput(chartConfigSchema, config);
  if (parsed) assertSectionTakes(section, parsed);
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
  const dashboard = await findWritableDashboard(dashboardId);
  const data = await chartData(input, dashboard.section, copyOf);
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
  return prisma.dashboardChart.update({ where: { id }, data: await chartData(changes, chart.section, chart.config) });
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
 * Moves a chart to the end of another dashboard: a given one, whose section must take its sources, or the first
 * general one of a project (or of the general dashboards when no project), created when there is none. Its data then
 * follow the scope of that dashboard.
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
    dashboard =
      (await prisma.dashboard.findFirst({ where: { section: 'GENERAL', projectId: target.projectId, archivedAt: null }, orderBy: BY_POSITION })) ??
      (await createDashboard('Tableau de bord', target.projectId));
  }
  if (dashboard.id === chart.dashboardId) return dashboard;
  // A configuration that no longer validates is read as the default one of the section it is in.
  assertSectionTakes(dashboard.section, parseChartConfig(chart.config, SECTION_SOURCES[chart.section]));
  const position = await nextPositionIn('dashboardChart', { dashboardId: dashboard.id });
  await prisma.dashboardChart.update({ where: { id }, data: { dashboardId: dashboard.id, position } });
  return dashboard;
}

/** Writes of the archive of the elements of the dashboards archived through the generic mutation (`setArchived`). */
export const DASHBOARDS_ARCHIVE_WRITES = {
  DASHBOARD: (ids, archivedAt) => prisma.dashboard.updateMany(archivedRows(ids, archivedAt)),
} satisfies Partial<ArchiveWrites>;

/** What a workspace becoming personal takes from its dashboards: dashboards and charts deleted, charts that lose data sets. */
export interface PersonalDashboardLosses {
  dashboards: number;
  charts: number;
  trimmedCharts: number;
}

/**
 * What a workspace becoming personal takes from its dashboards: the dashboards of the accounting (with their
 * charts), the charts of the invoicing elsewhere (their own source), and the charts that only lose their data sets of
 * the invoicing (`chartWithoutSource`). Run in the workspace.
 * @returns {Promise<PersonalDashboardLosses>} Numbers.
 */
export async function personalDashboardLosses(): Promise<PersonalDashboardLosses> {
  const [dashboards, charts] = await Promise.all([prisma.dashboard.count({ where: { section: 'ACCOUNTING' } }), billingCharts()]);
  return { dashboards, charts: charts.gone.length, trimmedCharts: charts.changed.length };
}

/**
 * Charts out of the dashboards of the accounting that read the invoicing: those that go (their own source), and
 * those that keep their own source and lose their data sets of the invoicing (with their new configuration).
 * @returns {Promise<{ gone: string[], changed: { id: string, config: unknown }[] }>} Charts.
 */
async function billingCharts(): Promise<{ gone: string[]; changed: { id: string; config: unknown }[] }> {
  const charts = await prisma.dashboardChart.findMany({ where: { dashboard: { section: { not: 'ACCOUNTING' } } }, select: { id: true, config: true } });
  const gone: string[] = [];
  const changed: { id: string; config: unknown }[] = [];
  for (const chart of charts) {
    // A configuration is always stored as an object: anything else is left alone.
    if (!chart.config || typeof chart.config !== 'object') continue;
    const config = chartWithoutSource(chart.config, PRO_CHART_SOURCE);
    if (config === null) gone.push(chart.id);
    else if (config !== chart.config) changed.push({ id: chart.id, config });
  }
  return { gone, changed };
}

/**
 * Takes the invoicing out of the dashboards of a workspace becoming personal (`personalDashboardLosses`): its
 * dashboards of the accounting deleted with their charts, the charts of the invoicing deleted, the data sets of the
 * invoicing removed from the other charts. Archived ones too. Run in the workspace, in the transaction of the change.
 * @returns {Promise<void>}
 */
export async function dropBillingCharts(): Promise<void> {
  await prisma.dashboard.deleteMany({ where: { section: 'ACCOUNTING' } });
  const { gone, changed } = await billingCharts();
  if (gone.length) await prisma.dashboardChart.deleteMany({ where: { id: { in: gone } } });
  for (const chart of changed) await prisma.dashboardChart.update({ where: { id: chart.id }, data: { config: toJson(chart.config) } });
}

/**
 * Configuration of a chart once the rows it cites that went are dropped: as rewritten while it still validates; else
 * its sprint (burndown) and its categories detailed kept as they were (gone: the chart draws nothing for them), so that
 * it is not read as the default configuration of its section.
 * @param {unknown} before Configuration as stored.
 * @param {unknown} after Configuration rewritten.
 * @returns {unknown} Configuration to write.
 */
function keptChartConfig(before: unknown, after: unknown): unknown {
  if (chartConfigSchema.safeParse(after).success || !chartConfigSchema.safeParse(before).success) return after;
  const stored = before as { sprintId?: unknown; treasury?: { detailCategoryId?: unknown }; datasets?: { treasury?: { detailCategoryId?: unknown } }[] };
  const kept = after as typeof stored;
  /**
   * Treasury filters with their category detailed as stored.
   * @param {{ detailCategoryId?: unknown } | undefined} filters Filters rewritten.
   * @param {{ detailCategoryId?: unknown } | undefined} was Filters as stored.
   * @returns {object | undefined} Filters.
   */
  const detailed = (filters: { detailCategoryId?: unknown } | undefined, was: { detailCategoryId?: unknown } | undefined) =>
    was?.detailCategoryId === undefined ? filters : { ...filters, detailCategoryId: was.detailCategoryId };
  return {
    ...kept,
    ...(stored.sprintId !== undefined && { sprintId: stored.sprintId }),
    ...(kept.treasury && { treasury: detailed(kept.treasury, stored.treasury) }),
    ...(kept.datasets && { datasets: kept.datasets.map((dataset, index) => ({ ...dataset, treasury: detailed(dataset.treasury, stored.datasets?.[index]?.treasury) })) }),
  };
}

/** Saved filters of the charts (`DashboardChart.config`), rewritten when a row they cite goes. */
export const CHART_FILTER_ROWS: SavedFilterRows = {
  rows: async () => (await prisma.dashboardChart.findMany({ select: { id: true, config: true } })).map((chart) => ({ id: chart.id, value: chart.config })),
  write: (id, config) => prisma.dashboardChart.update({ where: { id }, data: { config } }),
  settled: keptChartConfig,
};
