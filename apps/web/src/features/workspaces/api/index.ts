import { useQuery } from '@tanstack/react-query';
import { useInvalidatingMutation } from '../../../api/mutation';
import { dashboardsKey, workspacesQueryKey } from '../../../api/query-keys';
import { graphql } from '../../../graphql';
import type { NotificationSource, PersonalSwitchLossesQuery, WorkspaceKind, WorkspacesQuery } from '../../../graphql/graphql';
import { execute, executeLong } from '../../../api/graphql-client';
import { rememberWorkspace } from './switch';

export type Workspace = WorkspacesQuery['workspaces'][number];
export type { NotificationSource, WorkspaceKind };

/** What a workspace loses in becoming personal (the invoicing of its dashboards). */
export type PersonalSwitchLosses = PersonalSwitchLossesQuery['personalSwitchLosses'];

const WorkspacesQueryDocument = graphql(`
  query Workspaces {
    workspaces {
      id
      label
      kind
      position
      notifyElsewhere
      weekStart
      weekEnd
    }
    currentWorkspaceId
  }
`);

const CreateWorkspaceMutation = graphql(`
  mutation CreateWorkspace($input: WorkspaceInput!) {
    createWorkspace(input: $input) {
      id
    }
  }
`);

const PersonalSwitchLossesDocument = graphql(`
  query PersonalSwitchLosses($id: ID!) {
    personalSwitchLosses(id: $id) {
      dashboards
      charts
      trimmedCharts
    }
  }
`);

/**
 * What a workspace loses in becoming personal, counted right before its confirmation.
 * @param {string} id Workspace.
 * @returns {Promise<PersonalSwitchLosses>} Numbers.
 */
export async function fetchPersonalSwitchLosses(id: string): Promise<PersonalSwitchLosses> {
  return (await execute(PersonalSwitchLossesDocument, { id })).personalSwitchLosses;
}

const UpdateWorkspaceMutation = graphql(`
  mutation UpdateWorkspace($id: ID!, $input: WorkspacePatch!) {
    updateWorkspace(id: $id, input: $input) {
      id
    }
  }
`);

const SetWorkspaceNotificationsMutation = graphql(`
  mutation SetWorkspaceNotifications($id: ID!, $sources: [NotificationSource!]!) {
    setWorkspaceNotifications(id: $id, sources: $sources) {
      id
    }
  }
`);

const SetWorkspaceWeekMutation = graphql(`
  mutation SetWorkspaceWeek($id: ID!, $start: Int!, $end: Int!) {
    setWorkspaceWeek(id: $id, start: $start, end: $end) {
      id
    }
  }
`);

const MoveWorkspaceMutation = graphql(`
  mutation MoveWorkspace($id: ID!, $index: Int!) {
    moveWorkspace(id: $id, index: $index)
  }
`);

const DeleteWorkspaceMutation = graphql(`
  mutation DeleteWorkspace($id: ID!) {
    deleteWorkspace(id: $id)
  }
`);

export { workspacesQueryKey };

/**
 * Workspaces and the one the app works in (remembered, and the requests of the tab pinned to it).
 * @returns {UseQueryResult<WorkspacesQuery>} Query state.
 */
export function useWorkspaces() {
  return useQuery({
    queryKey: workspacesQueryKey,
    queryFn: async () => {
      const data = await execute(WorkspacesQueryDocument);
      // The requests of this tab stay in this workspace from now on (before the pages load).
      rememberWorkspace(data.currentWorkspaceId);
      return data;
    },
    staleTime: Infinity,
  });
}

/**
 * Workspace the app shows (loaded before the pages: see the workspace gate of the layout).
 * @returns {{ workspace: Workspace | undefined, perso: boolean }} Workspace, and whether it is personal (no
 * invoicing, clients nor company).
 */
export function useActiveWorkspace(): { workspace: Workspace | undefined; perso: boolean } {
  const { data } = useWorkspaces();
  const workspace = data?.workspaces.find((item) => item.id === data.currentWorkspaceId);
  return { workspace, perso: workspace?.kind === 'PERSO' };
}

/**
 * Creating, changing (notifications included), moving and deleting workspaces.
 * @returns {object} Mutations.
 */
export function useWorkspaceMutations() {
  const changed = { invalidate: [workspacesQueryKey] };
  return {
    create: useInvalidatingMutation(async (input: { label: string; kind: WorkspaceKind }) => (await execute(CreateWorkspaceMutation, { input })).createWorkspace.id, changed),
    // Becoming personal takes the invoicing out of the dashboards: they are reloaded too.
    update: useInvalidatingMutation((variables: { id: string; input: { label?: string; kind?: WorkspaceKind } }) => execute(UpdateWorkspaceMutation, variables), {
      invalidate: [workspacesQueryKey, dashboardsKey],
    }),
    setNotifications: useInvalidatingMutation((variables: { id: string; sources: NotificationSource[] }) => execute(SetWorkspaceNotificationsMutation, variables), changed),
    // Every « this week » follows: everything is reloaded.
    setWeek: useInvalidatingMutation((variables: { id: string; start: number; end: number }) => execute(SetWorkspaceWeekMutation, variables), { invalidate: [[]] }),
    move: useInvalidatingMutation((variables: { id: string; index: number }) => execute(MoveWorkspaceMutation, variables), changed),
    remove: useInvalidatingMutation((id: string) => executeLong(DeleteWorkspaceMutation, { id }), changed),
  };
}
