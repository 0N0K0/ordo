import { NOTIFICATION_SOURCES, WORKSPACE_KINDS, type TableColumnDefaults } from '@ordo/shared';
import { done } from '../errors';
import * as workspaces from '../../services/workspaces/workspaces';
import type { PersonalDashboardLosses } from '../../services/dashboards/dashboards';
import { currentWorkspaceId } from '../../workspace-context';
import { patchOf } from '../patch-input';
import { builder } from '../builder';

const WorkspaceKind = builder.enumType('WorkspaceKind', {
  description: 'Professional (invoicing, clients, company) or personal workspace.',
  values: WORKSPACE_KINDS,
});

const NotificationSource = builder.enumType('NotificationSource', {
  description: 'Kind of notification a workspace can give while another one is open.',
  values: NOTIFICATION_SOURCES,
});

builder.prismaObject('Workspace', {
  fields: (t) => ({
    id: t.exposeID('id'),
    label: t.exposeString('label'),
    kind: t.expose('kind', { type: WorkspaceKind }),
    position: t.exposeInt('position'),
    notifyElsewhere: t.field({
      type: [NotificationSource],
      description: 'Notifications it still gives while another workspace is open.',
      resolve: (workspace) => workspace.notifyElsewhere,
    }),
    weekStart: t.exposeInt('weekStart', { description: 'First day of its weeks, 1 (Monday) to 7 (Sunday).' }),
    weekEnd: t.exposeInt('weekEnd', { description: 'Last day of its weeks, included; the first one: weeks of 8 days, overlapping.' }),
  }),
});

const WorkspaceInput = builder.inputType('WorkspaceInput', {
  fields: (t) => ({
    label: t.string({ required: true }),
    kind: t.field({ type: WorkspaceKind, required: true }),
  }),
});

const WorkspacePatch = builder.inputType('WorkspacePatch', {
  description: 'Changes of a workspace (omitted fields unchanged).',
  fields: (t) => ({ label: t.string(), kind: t.field({ type: WorkspaceKind }) }),
});

const PersonalSwitchLossesRef = builder.objectRef<PersonalDashboardLosses>('PersonalSwitchLosses').implement({
  description: 'What a professional workspace loses in becoming personal (the invoicing of its dashboards), for its confirmation.',
  fields: (t) => ({
    dashboards: t.exposeInt('dashboards', { description: 'Dashboards of the accounting page, deleted with their charts.' }),
    charts: t.exposeInt('charts', { description: 'Other charts of the invoicing (their own source), deleted.' }),
    trimmedCharts: t.exposeInt('trimmedCharts', { description: 'Charts of another source that lose their data sets of the invoicing (kept).' }),
  }),
});

builder.queryFields((t) => ({
  personalSwitchLosses: t.field({
    type: PersonalSwitchLossesRef,
    description: 'What a workspace loses in becoming personal, counted for its confirmation (nothing for a personal one); refused as the change would be.',
    args: { id: t.arg.id({ required: true }) },
    resolve: (_root, { id }) => workspaces.personalSwitchLosses(id),
  }),
  workspaces: t.prismaField({
    type: ['Workspace'],
    description: 'Workspaces, in the order of the switcher.',
    resolve: () => workspaces.listWorkspaces(),
  }),
  currentWorkspaceId: t.id({
    description: 'Workspace the request works in (the one the app asks for, or the first one).',
    resolve: () => currentWorkspaceId(),
  }),
}));

builder.mutationFields((t) => ({
  createWorkspace: t.prismaField({
    type: 'Workspace',
    args: { input: t.arg({ type: WorkspaceInput, required: true }) },
    resolve: (_query, _root, { input }) => workspaces.createWorkspace(input),
  }),
  updateWorkspace: t.prismaField({
    type: 'Workspace',
    description: 'Renames a workspace or changes its kind, checked as the whole workspace (it only becomes personal without clients nor invoicing documents).',
    args: { id: t.arg.id({ required: true }), input: t.arg({ type: WorkspacePatch, required: true }) },
    resolve: (_query, _root, { id, input }) => workspaces.updateWorkspace(id, patchOf(input, [])),
  }),
  setWorkspaceNotifications: t.prismaField({
    type: 'Workspace',
    description: 'Chooses the notifications a workspace still gives while another one is open.',
    args: { id: t.arg.id({ required: true }), sources: t.arg({ type: [NotificationSource], required: true }) },
    resolve: (_query, _root, { id, sources }) => workspaces.setWorkspaceNotifications(id, sources),
  }),
  setWorkspaceWeek: t.prismaField({
    type: 'Workspace',
    description: 'Sets the first and last days of the weeks of a workspace (1 = Monday … 7 = Sunday).',
    args: { id: t.arg.id({ required: true }), start: t.arg.int({ required: true }), end: t.arg.int({ required: true }) },
    resolve: (_query, _root, { id, start, end }) => workspaces.setWorkspaceWeek(id, { start, end }),
  }),
  moveWorkspace: t.boolean({
    args: { id: t.arg.id({ required: true }), index: t.arg.int({ required: true }) },
    resolve: (_root, { id, index }) => done(workspaces.moveWorkspace(id, index)),
  }),
  deleteWorkspace: t.boolean({
    description: 'Deletes a workspace and everything in it (not the last one).',
    args: { id: t.arg.id({ required: true }) },
    resolve: (_root, { id }) => done(workspaces.deleteWorkspace(id)),
  }),
}));

const TableColumnDefaultsRef = builder.objectRef<TableColumnDefaults>('TableColumnDefaults').implement({
  description: 'Columns new views of a data table of the workspace start with: their order, those hidden, those pinned, the column of its tree.',
  fields: (t) => ({
    columnOrder: t.exposeStringList('columnOrder'),
    hiddenColumns: t.exposeStringList('hiddenColumns'),
    pinnedColumns: t.exposeStringList('pinnedColumns', { description: 'Columns pinned on the left, in their order among the columns.' }),
    treeColumn: t.exposeString('treeColumn', { nullable: true, description: 'Column carrying the tree of a table of rows in a tree; null: the label.' }),
  }),
});

const TableColumnLayoutInput = builder.inputType('TableColumnLayoutInput', {
  description: 'Order, hidden and pinned columns of a data table, and the column of its tree.',
  fields: (t) => ({
    columnOrder: t.stringList({ required: true }),
    hiddenColumns: t.stringList({ required: true }),
    pinnedColumns: t.stringList({ required: true }),
    treeColumn: t.string(),
  }),
});

builder.queryFields((t) => ({
  tableColumnDefaults: t.field({
    type: TableColumnDefaultsRef,
    description: 'Columns new views of a data table start with in the workspace (chosen for it, else the app’s).',
    args: { tableKey: t.arg.string({ required: true }) },
    resolve: (_root, { tableKey }) => workspaces.tableColumnDefaults(tableKey),
  }),
}));

builder.mutationFields((t) => ({
  setTableColumnDefaults: t.field({
    type: TableColumnDefaultsRef,
    description: 'Chooses the columns new views of a data table start with; without a layout, gives back the app’s.',
    args: { tableKey: t.arg.string({ required: true }), layout: t.arg({ type: TableColumnLayoutInput }) },
    resolve: (_root, { tableKey, layout }) => workspaces.setTableColumnDefaults(tableKey, layout ?? null),
  }),
}));
