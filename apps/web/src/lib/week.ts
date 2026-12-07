import { workspacesQueryKey } from '../features/workspaces/api';
import { DEFAULT_WEEK, readWeek, type WeekSpan } from '@ordo/shared';
import type { WorkspacesQuery } from '../graphql/graphql';
import { queryClient } from '../api/query-client';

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

/**
 * First day of the week of the calendar (FullCalendar): 0 (Sunday) to 6 (Saturday). The date pickers always start on
 * Monday.
 * @param {WeekSpan} week Week.
 * @returns {0 | 1 | 2 | 3 | 4 | 5 | 6} Day.
 */
export const calendarFirstDay = (week: WeekSpan) => (week.start % 7) as 0 | 1 | 2 | 3 | 4 | 5 | 6;
