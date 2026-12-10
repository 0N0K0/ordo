import { Select, Stack, Text } from '@mantine/core';
import { useState } from 'react';
import { formCallbacks } from '../../../components/feedback/form-feedback';
import type { TaskContext } from '../../tasks/hooks/use-task-context';
import { DASHBOARD_SECTIONS, parseChartConfig, SECTION_SOURCES, sectionChartIssue, type DashboardSection } from '@ordo/shared';
import { useDashboardMutations, useDashboards, type DashboardChart, type DashboardsScope } from '../api';
import { useActiveWorkspace } from '../../workspaces/api';
import { treeSelectProps } from '../../../components/tree/tree-select';
import { FormActions } from '../../../components/dialogs/FormActions';
import { unarchived } from '../../../lib/archive';

const GENERAL = 'general';

/** Destination of the treasury or accounting dashboards, and its name. */
const SECTION_DESTINATIONS: Record<Exclude<DashboardSection, 'GENERAL'>, { value: string; label: string; none: string }> = {
  TREASURY: {
    value: 'section:TREASURY',
    label: 'Tableau de bord de la trésorerie',
    none: 'Aucun autre tableau de bord de la trésorerie : créez-en un dans l’onglet « Tableau de bord » de la page Trésorerie.',
  },
  ACCOUNTING: {
    value: 'section:ACCOUNTING',
    label: 'Tableau de bord de la facturation',
    none: 'Aucun autre tableau de bord de la facturation : créez-en un dans l’onglet « Tableau de bord » de la page Facturation.',
  },
};

/**
 * Section and project of a destination.
 * @param {string} destination Destination: general, a section of the treasury or accounting, or a project.
 * @returns {DashboardsScope} Its dashboards.
 */
function destinationScope(destination: string): DashboardsScope {
  if (destination === GENERAL) return { section: 'GENERAL', projectId: null };
  const section = DASHBOARD_SECTIONS.find((item) => item !== 'GENERAL' && SECTION_DESTINATIONS[item].value === destination);
  return section ? { section, projectId: null } : { section: 'GENERAL', projectId: destination };
}

interface TransferChartFormProps {
  chart: DashboardChart;
  /** Section and project of the dashboard the chart is on. */
  scope: DashboardsScope;
  context: TaskContext;
  onDone: () => void;
}

/**
 * Moves a chart to another dashboard: the general dashboards or those of a project (a project without one gets
 * a new dashboard; the archived ones are not offered), or those of the treasury or accounting when they take all its
 * sources (one must exist; no invoicing in a personal workspace). The chart leaves its dashboard and is then computed
 * on the scope of the new one.
 * @param {TransferChartFormProps} props Component props.
 * @returns {JSX.Element} Form.
 */
export function TransferChartForm({ chart, scope, context, onDone }: TransferChartFormProps) {
  const { perso } = useActiveWorkspace();
  const config = parseChartConfig(chart.config, SECTION_SOURCES[scope.section]);
  // The sections taking every source of the chart.
  const sections = DASHBOARD_SECTIONS.filter((section) => section !== 'GENERAL' && !(perso && section === 'ACCOUNTING') && !sectionChartIssue(section, config)).map(
    (section) => SECTION_DESTINATIONS[section as Exclude<DashboardSection, 'GENERAL'>],
  );
  const [destination, setDestination] = useState<string>(scope.section === 'GENERAL' ? (scope.projectId ?? GENERAL) : SECTION_DESTINATIONS[scope.section].value);
  const target = destinationScope(destination);
  const targetProject = target.projectId;
  const targetSection = target.section === 'GENERAL' ? null : SECTION_DESTINATIONS[target.section];
  const { data: dashboards } = useDashboards(target);
  // An archived dashboard takes no chart.
  const choices = unarchived(dashboards ?? []).filter((dashboard) => !dashboard.charts.some((item) => item.id === chart.id));
  const [dashboardId, setDashboardId] = useState<string | null>(null);
  const { transferChart } = useDashboardMutations();
  const chosen = choices.find((dashboard) => dashboard.id === dashboardId)?.id ?? choices[0]?.id ?? null;
  const destinationProps = treeSelectProps([
    { value: GENERAL, label: 'Tableau de bord général (tous les projets)', nodeLabel: 'Tableau de bord général (tous les projets)', depth: 0, parent: null },
    ...sections.map((section) => ({ value: section.value, label: section.label, nodeLabel: section.label, depth: 0, parent: null })),
    ...context.projectOptions(unarchived(context.projects)),
  ]);

  return (
    <Stack gap="md">
      <Select
        label="Destination"
        searchable
        allowDeselect={false}
        {...destinationProps}
        value={destination}
        onChange={(value) => {
          if (!value) return;
          setDestination(value);
          setDashboardId(null);
        }}
        data-autofocus
      />
      {choices.length > 0 ? (
        <Select label="Tableau de bord" allowDeselect={false} data={choices.map((dashboard) => ({ value: dashboard.id, label: dashboard.label }))} value={chosen} onChange={setDashboardId} />
      ) : (
        dashboards && (
          <Text size="sm" c="dimmed">
            {targetSection
              ? targetSection.none
              : targetProject
              ? 'Ce projet n’a pas encore de tableau de bord : un tableau « Tableau de bord » sera créé.'
              : 'Aucun autre tableau de bord général : un tableau « Tableau de bord » sera créé.'}
          </Text>
        )
      )}
      <Text size="xs" c="dimmed">
        Le graphique quitte son tableau de bord actuel.{targetProject ? ' Il ne comptera plus que le projet et ses sous-projets.' : ' Il comptera tous les projets.'}
      </Text>
      <FormActions
        onCancel={onDone}
        submitLabel="Déplacer"
        loading={transferChart.isPending}
        // A treasury or accounting dashboard is never created here.
        disabled={!dashboards || (targetSection !== null && !chosen)}
        onSubmit={() => transferChart.mutate({ id: chart.id, dashboardId: chosen, projectId: targetProject }, formCallbacks(null, 'Graphique déplacé.', onDone))}
      />
    </Stack>
  );
}
