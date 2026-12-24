import { withoutDrafts } from '../../../lib/drafts';
import { useDebouncedValue } from '@mantine/hooks';
import { addDays, type ChartConfig, subtreeOf } from '@ordo/shared';
import { useMemo } from 'react';
import { currentWeek } from '../../../api/current-week';
import { monthOfDay, parisToday } from '../../../lib/dates';
import { useAccountingDocuments, useImportedDocuments } from '../../accounting/api/documents';
import type { Task } from '../../tasks/api';
import { filterUses, matchTasks } from '../../tasks/lib/task-columns';
import { useTaskColumns } from '../../tasks/hooks/use-task-columns';
import type { TaskContext } from '../../tasks/hooks/use-task-context';
import { useTreasuryAccounts, useTreasuryBudgetChart, useTreasuryEntries, useTreasuryProjection, useTreasurySettings } from '../../treasury/api';
import { periodRange, type ChartData } from '../lib/aggregate';
import { sprintTaskKey, useSprintTaskStatuses, type DashboardsScope } from '../api';
import { datasetParts, mergeDatasets } from '../lib/datasets';
import { budgetChartData } from '../lib/budget-records';
import { documentChartData, treasuryChartData } from '../lib/finance-records';
import { taskChartData, type SprintView } from '../lib/task-records';

/**
 * Data of a chart: each of its data sets from its source (tasks: its filter on top of the dashboard scope;
 * accounting documents or treasury movements: of the project tree for a project dashboard; budgets: those of the
 * workspace, of the months of the period), joined on the
 * axis with their comparisons when there are several.
 * @param {ChartConfig} config Configuration.
 * @param {DashboardsScope} scope Scope of the dashboard: every record, or those of a project tree.
 * @param {TaskContext | null} context Task context.
 * @returns {{ data: ChartData | null, isPending: boolean, error: Error | null }} Data.
 */
export function useChartData(config: ChartConfig, scope: DashboardsScope, context: TaskContext | null) {
  const today = parisToday();
  // The week of the workspace, the same object while its days stay the same (the data are not computed again).
  const { start: weekStart, end: weekEnd } = currentWeek();
  const week = useMemo(() => ({ start: weekStart, end: weekEnd }), [weekStart, weekEnd]);
  const parts = useMemo(() => datasetParts(config), [config]);
  const sources = new Set(parts.map((part) => part.config.source));

  // Tasks: those of the scope (a project tree) each data set keeps, filtered here in the words of the task table.
  const needsDoable = parts.some((part) => part.config.source === 'tasks' && filterUses(part.config.filter, 'doableNow'));
  const columns = useTaskColumns(context, today, { doable: needsDoable });
  const [debouncedParts] = useDebouncedValue(parts, 250);
  const projectsInScope = useMemo(() => (scope.projectId && context ? subtreeOf(context.projects, scope.projectId) : null), [scope.projectId, context]);
  // A draft counts in no chart.
  const scoped = useMemo(() => withoutDrafts(context?.tasks ?? []).filter((task) => !projectsInScope || (task.projectId !== null && projectsInScope.has(task.projectId))), [context, projectsInScope]);
  const matchingData = useMemo(
    () => debouncedParts.map((part) => (part.config.source === 'tasks' && context ? matchTasks(scoped, columns, part.config, today).map((task) => task.id) : undefined)),
    [debouncedParts, scoped, columns, context, today],
  );

  // Charts by sprint: the tasks matching at the end of each ended sprint, with their statuses then.
  const bySprintParts = useMemo(
    () => parts.map((part) => part.config.source === 'tasks' && part.config.type !== 'burndown' && (part.config.dimension === 'sprint' || part.config.series === 'sprint')),
    [parts],
  );
  const sprintAware = bySprintParts.some(Boolean);
  const sprintStatuses = useSprintTaskStatuses(today, sprintAware);
  const sprintMatchingData = useMemo(
    () =>
      debouncedParts.map((part, index) => {
        if (!bySprintParts[index] || !context || !sprintStatuses.data) return undefined;
        const statuses = sprintStatuses.data;
        const matches = new Map<string, Set<string>>();
        for (const sprint of context.sprints.filter((item) => item.endDate < today)) {
          // Its tasks, each with the status it had at the end of the sprint.
          const tasks = scoped
            .filter((task) => task.sprintIds.includes(sprint.id))
            .map((task) => {
              const then = statuses.get(sprintTaskKey(sprint.id, task.id));
              return then ? { ...task, statusId: then.statusId, closed: then.closed } : task;
            });
          matches.set(sprint.id, new Set(matchTasks(tasks, columns, part.config, today).map((task) => task.id)));
        }
        return matches;
      }),
    [debouncedParts, bySprintParts, context, sprintStatuses.data, scoped, columns, today],
  );

  // Documents.
  const documents = useAccountingDocuments({}, sources.has('documents'));
  const imported = useImportedDocuments(
    {},
    parts.some((part) => part.config.source === 'documents' && part.config.documents.includeImported),
  );

  // Treasury: actual entries of the period, the projection for the balance and the expected movements.
  const [from, to] = periodRange(config.period, today, week);
  const range = {
    from: from ?? '2000-01-01',
    to: to ? addDays(to, -1) : addDays(today, 365),
  };
  const treasuryParts = parts.filter((part) => part.config.source === 'treasury');
  const forecast = treasuryParts.some((part) => part.config.treasury.includeForecast);
  const needsProjection = forecast || treasuryParts.some((part) => part.config.measure === 'balance');
  const treasury = treasuryParts.length > 0;
  const entries = useTreasuryEntries({ ...range, accountId: null }, treasury);
  const projection = useTreasuryProjection(
    {
      today,
      from: range.from,
      until: forecast ? (range.to > today ? range.to : today) : today,
    },
    treasury && needsProjection,
  );
  const accounts = useTreasuryAccounts(treasury);
  const treasurySettings = useTreasurySettings();
  // Budgets: the rows of the months of the period (those of the whole workspace, even in a project dashboard); the
  // whole period from the first budget or movement.
  const budgets = sources.has('budgets');
  const budgetRows = useTreasuryBudgetChart(from ? monthOfDay(from) : null, monthOfDay(range.to), budgets);

  const projects = projectsInScope;

  const data = useMemo((): ChartData | null => {
    if (!context) return null;
    const results: { part: (typeof parts)[number]; data: ChartData }[] = [];
    for (const [index, part] of parts.entries()) {
      const partConfig = part.config;
      let partData: ChartData;
      if (partConfig.source === 'tasks') {
        const ids = matchingData[index];
        if (!ids) return null;
        const tasks = ids.map((id) => context.taskById.get(id)).filter((task): task is Task => task !== undefined);
        let bySprint: SprintView | undefined;
        if (bySprintParts[index]) {
          const matches = sprintMatchingData[index];
          if (!matches || !sprintStatuses.data) return null;
          const current = new Set(ids);
          const extraIds = new Set([...matches.values()].flatMap((set) => [...set]).filter((id) => !current.has(id)));
          bySprint = {
            current,
            matches,
            statuses: sprintStatuses.data,
            extraTasks: [...extraIds].map((id) => context.taskById.get(id)).filter((task): task is Task => task !== undefined),
          };
        }
        partData = taskChartData(tasks, partConfig, context, today, week, bySprint);
      } else if (partConfig.source === 'documents') {
        if (!documents.data || (partConfig.documents.includeImported && !imported.data)) return null;
        partData = documentChartData(documents.data, imported.data ?? [], partConfig, context, projects, today, week);
      } else if (partConfig.source === 'budgets') {
        if (!budgetRows.data || !treasurySettings.data) return null;
        partData = budgetChartData({
          rows: budgetRows.data,
          categories: treasurySettings.data.treasuryCategories,
          members: treasurySettings.data.treasuryMembers,
          relations: treasurySettings.data.treasuryRelations,
          contexts: treasurySettings.data.treasuryContexts,
          config: partConfig,
          today,
          week,
        });
      } else {
        if (!entries.data || !accounts.data || !treasurySettings.data || (needsProjection && !projection.data)) return null;
        partData = treasuryChartData({
          entries: entries.data,
          categories: treasurySettings.data.treasuryCategories,
          members: treasurySettings.data.treasuryMembers,
          relations: treasurySettings.data.treasuryRelations,
          contexts: treasurySettings.data.treasuryContexts,
          projection: projection.data ?? null,
          accounts: accounts.data,
          config: partConfig,
          context,
          projects,
          today,
          week,
        });
      }
      results.push({ part, data: partData });
    }
    if (results.length === 1 && config.comparisons.length === 0) return results[0].data;
    return mergeDatasets(results, config);
  }, [
    context,
    parts,
    matchingData,
    bySprintParts,
    sprintMatchingData,
    sprintStatuses.data,
    documents.data,
    imported.data,
    entries.data,
    projection.data,
    accounts.data,
    treasurySettings.data,
    budgetRows.data,
    needsProjection,
    config,
    projects,
    today,
    week,
  ]);

  const pending = (sources.has('tasks') && !context) || (sources.has('documents') && documents.isPending) || (treasury && entries.isPending) || (budgets && budgetRows.isPending);
  const error =
    (sources.has('documents') ? (documents.error ?? imported.error) : null) ??
    (treasury ? (entries.error ?? projection.error ?? accounts.error) : null) ??
    (budgets ? budgetRows.error : null) ??
    null;
  return { data, isPending: pending && !data, error };
}
