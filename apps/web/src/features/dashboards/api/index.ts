import { dashboardsKey, sprintTaskStatusesKey } from '../../../api/query-keys';
import { joinedKey, type DashboardSection } from '@ordo/shared';
import { useQuery } from '@tanstack/react-query';
import { moveToIndex, useInvalidatingMutation } from '../../../api/mutation';
import { patchedById, replacedById } from '../../../lib/sets';
import { graphql } from '../../../graphql';
import type { DashboardsQuery, SprintTaskStatusesQuery } from '../../../graphql/graphql';
import { execute } from '../../../api/graphql-client';

/**
 * Key of a task in a sprint, in the map of `useSprintTaskStatuses`.
 * @param {string} sprintId Sprint.
 * @param {string} taskId Task.
 * @returns {string} Key.
 */
export const sprintTaskKey = (sprintId: string, taskId: string): string => joinedKey(sprintId, taskId);

export type Dashboard = DashboardsQuery['dashboards'][number];
export type DashboardChart = Dashboard['charts'][number];

export { dashboardsKey };

export type SprintTaskStatus = SprintTaskStatusesQuery['sprintTaskStatuses'][number];

const SprintTaskStatusesDocument = graphql(`
  query SprintTaskStatuses($today: Date!) {
    sprintTaskStatuses(today: $today) {
      sprintId
      taskId
      statusId
      closed
    }
  }
`);

/**
 * Status of the tasks of the ended sprints at the end of each sprint, by "sprint|task".
 * @param {string} today Today in Paris.
 * @param {boolean} enabled Loaded (charts by sprint or filtered on it).
 * @returns {UseQueryResult<Map<string, SprintTaskStatus>>} Query state.
 */
export function useSprintTaskStatuses(today: string, enabled: boolean) {
  return useQuery({
    enabled,
    queryKey: [...sprintTaskStatusesKey, today],
    queryFn: async () => new Map((await execute(SprintTaskStatusesDocument, { today })).sprintTaskStatuses.map((item) => [sprintTaskKey(item.sprintId, item.taskId), item])),
  });
}

graphql(`
  fragment DashboardChartFields on DashboardChart {
    id
    dashboardId
    label
    config
    wide
    position
  }
`);

const DashboardsDocument = graphql(`
  query Dashboards($section: DashboardSection!, $projectId: ID) {
    dashboards(section: $section, projectId: $projectId) {
      id
      projectId
      section
      archived
      label
      position
      charts {
        ...DashboardChartFields
      }
    }
  }
`);

const CreateDashboard = graphql(`
  mutation CreateDashboard($label: String!, $projectId: ID, $section: DashboardSection!) {
    createDashboard(label: $label, projectId: $projectId, section: $section) {
      id
    }
  }
`);
const RenameDashboard = graphql(`
  mutation RenameDashboard($id: ID!, $label: String!) {
    renameDashboard(id: $id, label: $label) {
      id
    }
  }
`);
const DeleteDashboard = graphql(`
  mutation DeleteDashboard($id: ID!) {
    deleteDashboard(id: $id)
  }
`);
const MoveDashboard = graphql(`
  mutation MoveDashboard($id: ID!, $index: Int!) {
    moveDashboard(id: $id, index: $index)
  }
`);
const CreateChart = graphql(`
  mutation CreateDashboardChart($dashboardId: ID!, $input: DashboardChartInput!) {
    createDashboardChart(dashboardId: $dashboardId, input: $input) {
      id
    }
  }
`);
const UpdateChart = graphql(`
  mutation UpdateDashboardChart($id: ID!, $input: DashboardChartPatch!) {
    updateDashboardChart(id: $id, input: $input) {
      ...DashboardChartFields
    }
  }
`);
const DuplicateChart = graphql(`
  mutation DuplicateDashboardChart($id: ID!) {
    duplicateDashboardChart(id: $id) {
      ...DashboardChartFields
    }
  }
`);
const TransferChart = graphql(`
  mutation TransferDashboardChart($id: ID!, $dashboardId: ID, $projectId: ID) {
    transferDashboardChart(id: $id, dashboardId: $dashboardId, projectId: $projectId) {
      id
    }
  }
`);
const DeleteChart = graphql(`
  mutation DeleteDashboardChart($id: ID!) {
    deleteDashboardChart(id: $id)
  }
`);
const MoveChart = graphql(`
  mutation MoveDashboardChart($id: ID!, $index: Int!) {
    moveDashboardChart(id: $id, index: $index)
  }
`);

/** Dashboards a board shows: a section, and in the general one a project (or none). */
export interface DashboardsScope {
  section: DashboardSection;
  /** Project of the dashboards (general section only), or null. */
  projectId: string | null;
}

/**
 * Dashboards of a section (of a project, or without project), with their charts.
 * @param {DashboardsScope} scope Section and project.
 * @returns {UseQueryResult} Query state.
 */
export function useDashboards({ section, projectId }: DashboardsScope) {
  return useQuery({ queryKey: [...dashboardsKey, section, projectId], queryFn: async () => (await execute(DashboardsDocument, { section, projectId })).dashboards });
}

/**
 * Mutation refreshing the dashboards once done.
 * @param {(variables: TVariables) => Promise<TResult>} mutationFn Request.
 * @returns {UseMutationResult} Mutation state.
 */
function useDashboardMutation<TVariables, TResult>(mutationFn: (variables: TVariables) => Promise<TResult>) {
  return useInvalidatingMutation(mutationFn, { invalidate: [dashboardsKey] });
}

interface ChartValues {
  label: string;
  config: unknown;
  wide: boolean;
}

/**
 * Dashboards and charts edition.
 * @returns {object} Mutations.
 */
export function useDashboardMutations() {
  return {
    create: useDashboardMutation(async (variables: { label: string } & DashboardsScope) => (await execute(CreateDashboard, variables)).createDashboard),
    rename: useDashboardMutation(async (variables: { id: string; label: string }) => (await execute(RenameDashboard, variables)).renameDashboard),
    remove: useDashboardMutation(async (id: string) => (await execute(DeleteDashboard, { id })).deleteDashboard),
    move: useMoveDashboard(),
    createChart: useDashboardMutation(async (variables: { dashboardId: string; input: ChartValues }) => (await execute(CreateChart, variables)).createDashboardChart),
    // Some fields of a chart: written from the answer in the dashboards holding it, nothing reloaded (its data is read
    // from its configuration).
    updateChart: useInvalidatingMutation(async (variables: { id: string; input: Partial<ChartValues> }) => (await execute(UpdateChart, variables)).updateDashboardChart, {
      invalidate: [],
      holds: [dashboardsKey],
      written: (queryClient, chart) =>
        queryClient.setQueriesData<Dashboard[]>({ queryKey: dashboardsKey }, (list) => list && patchedById(list, chart.dashboardId, (dashboard) => ({ ...dashboard, charts: replacedById(dashboard.charts, chart) }))),
    }),
    duplicateChart: useDashboardMutation(async (id: string) => (await execute(DuplicateChart, { id })).duplicateDashboardChart),
    transferChart: useDashboardMutation(async (variables: { id: string; dashboardId: string | null; projectId: string | null }) => (await execute(TransferChart, variables)).transferDashboardChart),
    removeChart: useDashboardMutation(async (id: string) => (await execute(DeleteChart, { id })).deleteDashboardChart),
    moveChart: useMoveChart(),
  };
}

/**
 * Moves a dashboard among those of its scope, reordering the cached dashboards at once (drag and drop of its tab).
 * @returns {UseMutationResult} Mutation state.
 */
function useMoveDashboard() {
  return useInvalidatingMutation(async (variables: { id: string; index: number }) => (await execute(MoveDashboard, variables)).moveDashboard, {
    invalidate: [dashboardsKey],
    optimistic: (queryClient, { id, index }) => queryClient.setQueriesData<Dashboard[]>({ queryKey: dashboardsKey }, (dashboards) => (dashboards && moveToIndex(dashboards, id, index)) ?? dashboards),
  });
}

/**
 * Moves a chart in its dashboard, reordering the cached dashboards at once (drag and drop).
 * @returns {UseMutationResult} Mutation state.
 */
function useMoveChart() {
  return useInvalidatingMutation(async (variables: { id: string; index: number }) => (await execute(MoveChart, variables)).moveDashboardChart, {
    invalidate: [dashboardsKey],
    optimistic: (queryClient, { id, index }) =>
      queryClient.setQueriesData<Dashboard[]>({ queryKey: dashboardsKey }, (dashboards) =>
        dashboards?.map((dashboard) => {
          const charts = moveToIndex(dashboard.charts, id, index);
          return charts ? { ...dashboard, charts } : dashboard;
        }),
      ),
  });
}
