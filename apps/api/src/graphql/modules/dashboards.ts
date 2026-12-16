import { DASHBOARD_SECTIONS } from '@ordo/shared';
import { done } from '../errors';
import { prisma } from '../../db';
import * as dashboards from '../../services/dashboards/dashboards';
import { BY_POSITION } from '../../services/core/ordering';
import { builder } from '../builder';
import { patchOf } from '../patch-input';
import { reloaded } from '../reload';

const SectionEnum = builder.enumType('DashboardSection', {
  values: DASHBOARD_SECTIONS,
  description: 'Where a dashboard is shown: general (page and projects), treasury page (treasury charts only), accounting documents page (invoicing charts only).',
});

builder.prismaObject('Dashboard', {
  description: 'Dashboard of charts: general (of a project tree, or without project), of the treasury or of the accounting.',
  fields: (t) => ({
    id: t.exposeID('id'),
    projectId: t.exposeID('projectId', { nullable: true }),
    section: t.field({ type: SectionEnum, resolve: (dashboard) => dashboard.section }),
    label: t.exposeString('label'),
    position: t.exposeInt('position'),
    charts: t.relation('charts', { query: { orderBy: BY_POSITION } }),
  }),
});

builder.prismaObject('DashboardChart', {
  fields: (t) => ({
    id: t.exposeID('id'),
    dashboardId: t.exposeID('dashboardId'),
    label: t.exposeString('label'),
    config: t.field({ type: 'JSON', description: 'Chart configuration (shared chartConfigSchema).', resolve: (chart) => chart.config }),
    wide: t.exposeBoolean('wide'),
    position: t.exposeInt('position'),
  }),
});

const ChartInput = builder.inputType('DashboardChartInput', {
  fields: (t) => ({
    label: t.string({ required: true }),
    config: t.field({ type: 'JSON', required: true }),
    wide: t.boolean({ required: true }),
  }),
});

const ChartPatch = builder.inputType('DashboardChartPatch', {
  description: 'Changes of a chart (omitted fields unchanged).',
  fields: (t) => ({
    label: t.string(),
    config: t.field({ type: 'JSON' }),
    wide: t.boolean(),
  }),
});

builder.queryFields((t) => ({
  dashboards: t.prismaField({
    type: ['Dashboard'],
    description: 'Dashboards of a section (general by default): of a project, or those without project.',
    args: { section: t.arg({ type: SectionEnum, defaultValue: 'GENERAL' }), projectId: t.arg.id() },
    resolve: (query, _root, { section, projectId }) => prisma.dashboard.findMany({ ...query, where: { section: section ?? 'GENERAL', projectId: projectId ?? null }, orderBy: BY_POSITION }),
  }),
}));

builder.mutationFields((t) => ({
  createDashboard: t.prismaField({
    type: 'Dashboard',
    description: 'Creates a dashboard at the end of its section (general by default); a treasury or accounting one has no project; gives it as saved.',
    args: { label: t.arg.string({ required: true }), projectId: t.arg.id(), section: t.arg({ type: SectionEnum, defaultValue: 'GENERAL' }) },
    resolve: (query, _root, { label, projectId, section }) => reloaded(prisma.dashboard, query, dashboards.createDashboard(label, projectId ?? null, section ?? 'GENERAL')),
  }),
  renameDashboard: t.prismaField({
    type: 'Dashboard',
    description: 'Renames a dashboard; gives it back as saved.',
    args: { id: t.arg.id({ required: true }), label: t.arg.string({ required: true }) },
    resolve: (query, _root, { id, label }) => reloaded(prisma.dashboard, query, dashboards.renameDashboard(id, label)),
  }),
  deleteDashboard: t.boolean({
    args: { id: t.arg.id({ required: true }) },
    resolve: (_root, { id }) => done(dashboards.deleteDashboard(id)),
  }),
  moveDashboard: t.boolean({
    args: { id: t.arg.id({ required: true }), index: t.arg.int({ required: true }) },
    resolve: (_root, { id, index }) => done(dashboards.moveDashboard(id, index)),
  }),
  createDashboardChart: t.prismaField({
    type: 'DashboardChart',
    description: 'Creates a chart at the end of a dashboard; gives it as saved.',
    args: { dashboardId: t.arg.id({ required: true }), input: t.arg({ type: ChartInput, required: true }) },
    resolve: (query, _root, { dashboardId, input }) => reloaded(prisma.dashboardChart, query, dashboards.createChart(dashboardId, input)),
  }),
  updateDashboardChart: t.prismaField({
    type: 'DashboardChart',
    description: 'Changes some fields of a chart; gives it back as saved.',
    args: { id: t.arg.id({ required: true }), input: t.arg({ type: ChartPatch, required: true }) },
    resolve: (query, _root, { id, input }) => reloaded(prisma.dashboardChart, query, dashboards.updateChart(id, patchOf(input, []))),
  }),
  duplicateDashboardChart: t.prismaField({
    type: 'DashboardChart',
    description: 'Copies a chart in its dashboard; gives the copy as saved.',
    args: { id: t.arg.id({ required: true }) },
    resolve: (query, _root, { id }) => reloaded(prisma.dashboardChart, query, dashboards.duplicateChart(id)),
  }),
  transferDashboardChart: t.prismaField({
    type: 'Dashboard',
    description: 'Moves a chart to another dashboard whose section takes its sources (or to the first general one of a project, created if needed); gives that dashboard as saved.',
    args: { id: t.arg.id({ required: true }), dashboardId: t.arg.id(), projectId: t.arg.id() },
    resolve: (query, _root, { id, dashboardId, projectId }) => reloaded(prisma.dashboard, query, dashboards.transferChart(id, { dashboardId: dashboardId ?? null, projectId: projectId ?? null })),
  }),
  deleteDashboardChart: t.boolean({
    args: { id: t.arg.id({ required: true }) },
    resolve: (_root, { id }) => done(dashboards.deleteChart(id)),
  }),
  moveDashboardChart: t.boolean({
    args: { id: t.arg.id({ required: true }), index: t.arg.int({ required: true }) },
    resolve: (_root, { id, index }) => done(dashboards.moveChart(id, index)),
  }),
}));
