import { DEFAULT_WEEK, readWeek, type WeekSpan } from '@ordo/shared';
import type { WorkspacesQuery } from '../graphql/graphql';
import { queryClient } from './query-client';
import { workspacesQueryKey } from './query-keys';

/**
 * Week of the workspace the app shows (its first and last days), read from the loaded workspaces (they load before
 * the pages): Monday to Sunday until then.
 * @returns {WeekSpan} Week.
 */
export function currentWeek(): WeekSpan {
  const data = queryClient.getQueryData<WorkspacesQuery>(workspacesQueryKey);
  const workspace = data?.workspaces.find((item) => item.id === data.currentWorkspaceId);
  return workspace ? readWeek(workspace) : DEFAULT_WEEK;
}
