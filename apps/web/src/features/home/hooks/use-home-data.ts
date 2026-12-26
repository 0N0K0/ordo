import { withoutDrafts } from '../../../lib/drafts';
import { parisMidnight } from '../../../lib/dates';
import { addDays, entrySecondsWithin, filterPeriod, isTaskOverdue } from '@ordo/shared';
import { useMemo } from 'react';
import { useDoableTaskIds, useTaskWaitReasons, type Task, type TaskWaitReasons } from '../../tasks/api';
import { isArchivedTaskRow, matchTasks, taskTableRows, viewUses } from '../../tasks/lib/task-columns';
import { useDefaultTableView, useViewRows, type DefaultTableView } from '../../../components/data-table/views/use-default-view';
import { useTaskColumns } from '../../tasks/hooks/use-task-columns';
import { useTimeEntriesSince } from '../../time/api';
import { useNow } from '../../../hooks/use-now';
import { myTasksFilter } from '../../tasks/lib/my-tasks';
import type { TaskContext } from '../../tasks/hooks/use-task-context';
import { currentWeek } from '../../../api/current-week';
import { useCalendarEvents, type EventOccurrence } from '../../calendar/api';

/**
 * Events of the home page (Agenda card, navigation badge) between two days: the cancelled ones hidden, and not counted
 *.
 * @param {string} from First day.
 * @param {string} to Last day.
 * @returns {EventOccurrence[] | undefined} Events held, undefined while loading.
 */
export function useHeldEvents(from: string, to: string): EventOccurrence[] | undefined {
  const { data } = useCalendarEvents({ from, to });
  return useMemo(() => data?.filter((event) => !event.calledOff), [data]);
}

/**
 * My tasks of today (overdue, in progress, due, starting or running today), overdue first then by end date.
 * @param {TaskContext | null} context Task context.
 * @param {string} today Today.
 * @returns {{ tasks: Task[] | null, overdue: number }} Tasks (null while loading) and how many are overdue.
 */
export function useMyTodayTasks(context: TaskContext | null, today: string) {
  // Filtered here, in the words of the task table (its columns).
  const columns = useTaskColumns(context, today, { doable: false });
  return useMemo(() => {
    if (!context) return { tasks: null, overdue: 0 };
    const tasks = matchTasks(withoutDrafts(context.tasks), columns, { filter: myTasksFilter('today') }, today);
    const late = (task: Task) => isTaskOverdue(task, today);
    tasks.sort((a, b) => Number(late(b)) - Number(late(a)) || (a.dueDay ?? a.endDate ?? '9999').localeCompare(b.dueDay ?? b.endDate ?? '9999') || (a.number ?? 0) - (b.number ?? 0));
    return { tasks, overdue: tasks.filter(late).length };
  }, [context, columns, today]);
}

/** Section of a task on the home page: `now`, it can be done now; `later`, the others. */
export type HomeTaskSection = 'now' | 'later';

/** A task of the home page, in its section. */
export interface HomeTaskItem {
  key: string;
  section: HomeTaskSection;
  task: Task;
}

/** Tasks of the home page and what they are read from. */
export interface HomeTasks {
  /** Default view of the tasks page, null without any. */
  view: DefaultTableView['view'];
  /** The default view is still loading. */
  viewPending: boolean;
  /** Those that can be done now first, then the others, each in the order of the view. */
  items: HomeTaskItem[];
  /** How many can be done now. */
  nowCount: number;
  /** Why an open task cannot be done now, undefined while loading. */
  waitReasons: TaskWaitReasons | undefined;
  loading: boolean;
}

/**
 * Tasks of the home page (« Tâches » card, navigation badge): those of the default view of the tasks page (its filter,
 * search and sorts), archived ones left out; without any view yet, my tasks of today. Closed ones left out; those that
 * can be done now first, then the others.
 * @param {TaskContext | null} context Task context.
 * @param {Task[] | null} todayTasks My tasks of today (`useMyTodayTasks`), null while loading.
 * @param {string} today Today.
 * @returns {HomeTasks} Tasks.
 */
export function useHomeTasks(context: TaskContext | null, todayTasks: Task[] | null, today: string): HomeTasks {
  const { view, isPending } = useDefaultTableView('tasks');
  const columns = useTaskColumns(context, today, { doable: viewUses(view?.config, 'doableNow') });
  const doableIds = useDoableTaskIds(true);
  const waitReasons = useTaskWaitReasons(true);
  const rows = useMemo(() => taskTableRows(withoutDrafts(context?.tasks ?? [])), [context]);
  const shown = useViewRows({ view, columns, rows, archived: isArchivedTaskRow });
  const items = useMemo(() => {
    // A closed task is neither doable now nor later: left out.
    const tasks = (view ? shown.rows.flatMap((row) => (row.kind === 'task' ? [row.task] : [])) : (todayTasks ?? [])).filter((task) => !context?.isClosed(task));
    const item = (task: Task): HomeTaskItem => ({ key: task.id, section: doableIds?.has(task.id) ? 'now' : 'later', task });
    const all = tasks.map(item);
    return [...all.filter((entry) => entry.section === 'now'), ...all.filter((entry) => entry.section === 'later')];
  }, [view, shown, todayTasks, doableIds, context]);
  const loading = isPending || !context || !doableIds || !waitReasons || (!view && !todayTasks);
  return { view, viewPending: isPending, items, nowCount: items.filter((entry) => entry.section === 'now').length, waitReasons, loading };
}

/** Time tracked this week. */
export interface WeekTime {
  /** Seconds of today and of the week. */
  today: number;
  week: number;
  /** Seconds per project, most first. */
  byProject: { projectId: string; seconds: number }[];
}

/**
 * Time tracked since Monday, every project (a running timer counts up to now).
 * @param {string} today Today.
 * @returns {WeekTime | null} Time, or null while loading.
 */
export function useWeekTime(today: string): WeekTime | null {
  const [monday] = filterPeriod('thisWeek', today, currentWeek());
  const entries = useTimeEntriesSince(parisMidnight(monday));
  const running = entries.data?.some((entry) => !entry.endedAt && !entry.pausedAt && entry.duration === null) ?? false;
  const now = useNow(running);
  return useMemo(() => {
    if (!entries.data) return null;
    const time: WeekTime = { today: 0, week: 0, byProject: [] };
    const byProject = new Map<string, number>();
    // The part of each time within the week and within today (a timer running past midnight counts on both days).
    const weekStart = Date.parse(parisMidnight(monday));
    const dayStart = Date.parse(parisMidnight(today));
    const dayEnd = Date.parse(parisMidnight(addDays(today, 1)));
    for (const entry of entries.data) {
      const seconds = entrySecondsWithin(entry, weekStart, Number.POSITIVE_INFINITY, now);
      time.week += seconds;
      time.today += entrySecondsWithin(entry, dayStart, dayEnd, now);
      if (entry.projectId) byProject.set(entry.projectId, (byProject.get(entry.projectId) ?? 0) + seconds);
    }
    time.byProject = [...byProject.entries()].map(([projectId, seconds]) => ({ projectId, seconds })).sort((a, b) => b.seconds - a.seconds);
    return time;
  }, [entries.data, now, today, monday]);
}
