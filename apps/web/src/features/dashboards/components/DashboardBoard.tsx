import { ArchivedNotice } from '../../../components/feedback/ArchivedNotice';
import { ErrorAlert } from '../../../components/feedback/ErrorAlert';
import { DragHandle } from '../../../components/dnd/DragHandle';
import { ActionsMenu, type RowMenuEntry } from '../../../components/actions/ActionsMenu';
import { useTabParam } from '../../../components/tabs/use-tab-param';
import { SortableTabs } from '../../../components/tabs/SortableTabs';
import { ActionButton } from '../../../components/actions/ActionButton';
import { ActionsRow } from '../../../components/actions/ActionsRow';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { BlockSkeleton } from '../../../components/feedback/Skeletons';
import { confirmDestructive } from '../../../components/dialogs/confirm-destructive';
import { openFormPanel } from '../../../components/panels/panels';
import { Group, Paper, Stack, Text } from '@mantine/core';

import { chartLabelSchema, dashboardLabelSchema, movableChartPeriod, parseChartConfig, SECTION_SOURCES, type ChartConfig, type ChartSource, type DashboardSection } from '@ordo/shared';
import {
  ArrowBendUpRightIcon,
  ArrowsHorizontalIcon,
  BankIcon,
  ChartBarIcon,
  PiggyBankIcon,
  CheckSquareOffsetIcon,
  ReceiptIcon,
  FileImageIcon,
  FilePdfIcon,
  PencilSimpleIcon,
  PlusIcon,
  TableIcon,
  TextAaIcon,
  TrashIcon,
} from '@phosphor-icons/react';
import { SortableGrid } from '../../../components/dnd/SortableGrid';
import { useGridHandle } from '../../../components/dnd/grid-handle';
import { useEffect, useMemo, useRef, useState, type MutableRefObject, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import { notifyError, ON_ERROR, onMutationError } from '../../../components/feedback/notify';
import { moveEntries } from '../../../components/actions/move-entries';
import { useTaskContext, type TaskContext } from '../../tasks/hooks/use-task-context';
import { dashboardsKey, useDashboardMutations, useDashboards, type Dashboard, type DashboardChart, type DashboardsScope } from '../api';
import { useQueryClient } from '@tanstack/react-query';
import { duplicateRowsAction, rowMenuEntry } from '../../../components/data-table/selection/selection-actions';
import { cachedItem } from '../../../api/mutation';
import { ARCHIVED_MESSAGE } from '../../../lib/archive';
import { archiveEntry } from '../../../components/actions/archive-entries';
import { useSetArchived } from '../../../hooks/use-set-archived';
import { useArchivedToggle } from '../../../hooks/use-archived-toggle';
import { ShowArchivedSwitch } from '../../../components/filters/ShowArchivedSwitch';
import { ArchivedBadge } from '../../../components/feedback/ArchivedBadge';
import { ChartEditor } from './ChartEditor';
import { downloadChartsPdf, downloadChartTablePdf } from '../api/exports';
import { chartPng, chartSizeFor, type ExportScheme } from '../lib/chart-image';
import { download, fileName } from '../../../lib/download';
import { ImageExportForm } from './ImageExportForm';
import { chartTable, downloadChartCsv } from '../lib/chart-table';
import { describeChart, offeredSources, periodPartNames, proposedCharts, type ChartValues } from '../lib/chart-data';
import { useActiveWorkspace } from '../../workspaces/api';
import { useChartData } from '../hooks/use-chart-data';
import { ChartView } from './ChartView';
import { TransferChartForm } from './TransferChartForm';
import { countLabel } from '../lib/aggregate';
import { ChartPeriodNav } from './ChartPeriodNav';
import * as fmt from '../../../lib/format';
import { countOf, countWith } from '../../../lib/text';
import { openLabelForm } from '../../../components/dialogs/open-label-form';
import { useAsyncAction } from '../../../hooks/use-async-action';

/** Entry of each source in the menu « Nouveau graphique ». */
const NEW_CHART_SOURCES: Record<ChartSource, { label: string; icon: ReactNode }> = {
  tasks: { label: 'Tâches', icon: <CheckSquareOffsetIcon aria-hidden /> },
  documents: { label: 'Facturation (devis, factures…)', icon: <ReceiptIcon aria-hidden /> },
  treasury: { label: 'Trésorerie', icon: <BankIcon aria-hidden /> },
  budgets: { label: 'Budgets', icon: <PiggyBankIcon aria-hidden /> },
};

/** Image of a chart as exported. */
interface Capture {
  title: string;
  description: string;
  image: string;
}
/** How a chart is captured: colors, size it is drawn at (off screen), final image size. */
interface CaptureOptions {
  scheme: ExportScheme;
  /** Size to draw the chart at, off screen; as displayed when omitted. */
  render?: { width: number; height: number };
  /** Final image size, in pixels; the drawn size when omitted. */
  frame?: { width: number; height: number };
}
type Captures = MutableRefObject<Map<string, (options: CaptureOptions) => Promise<Capture>>>;

/** Chart drawn for printing: an A4 landscape page, below the title and description. */
const PRINT_SIZE = { width: 1120, height: 600 };

/**
 * Waits for a drawn chart in an element (its size is measured after a few frames).
 * @param {() => HTMLElement | null} element Element holding the chart.
 * @returns {Promise<HTMLElement>} Element, once its chart is drawn.
 */
function drawnChart(element: () => HTMLElement | null): Promise<HTMLElement> {
  return new Promise((resolve, reject) => {
    const started = performance.now();
    const check = () => {
      const current = element();
      const svg = current?.querySelector('svg.recharts-surface');
      if (current && svg && svg.getBoundingClientRect().width > 0) resolve(current);
      else if (performance.now() - started > 3000) reject(new Error('Le graphique n’a pas pu être préparé pour l’impression.'));
      else requestAnimationFrame(check);
    };
    requestAnimationFrame(check);
  });
}

interface ChartCardProps {
  chart: DashboardChart;
  index: number;
  count: number;
  scope: DashboardsScope;
  context: TaskContext;
  /** Title of the dashboard, for the file names. */
  dashboardLabel: string;
  captures: Captures;
  /** Opens the editor of a chart: this one (none given), or its copy. */
  onEdit: (chart?: DashboardChart) => void;
  /** Its dashboard is archived: only its exports. Optional. Default = false. */
  readOnly?: boolean;
}

/**
 * Chart of a dashboard, moved by its handle (drag and drop, or keyboard), with its actions: edit, duplicate,
 * width, order, move to another dashboard (general or
 * of a project), image and PDF exports, its data as CSV or PDF table, delete. On an archived dashboard: its exports only, and its period may still be moved (a view, not a change).
 * On a date axis (not a burndown, not the whole period), its period moves from the card (`ChartPeriodNav`), on screen
 * only until the page is loaded again: the chart, its subtitle and its exports show the period moved to.
 * @param {ChartCardProps} props Component props.
 * @returns {JSX.Element} Card.
 */
function ChartCard({ chart, index, count, scope, context, dashboardLabel, captures, onEdit, readOnly = false }: ChartCardProps) {
  const handle = useGridHandle();
  const saved = useMemo(() => parseChartConfig(chart.config, SECTION_SOURCES[scope.section]), [chart.config, scope.section]);
  const movable = movableChartPeriod(saved);
  const [moved, setMoved] = useState<ChartConfig['period'] | null>(null);
  // The period moved to is forgotten once the saved period changes (in the editor), or the chart no longer moves.
  const [follows, setFollows] = useState({ period: saved.period, movable });
  if (follows.period !== saved.period || follows.movable !== movable) {
    setFollows({ period: saved.period, movable });
    setMoved(null);
  }
  const period = movable && moved ? moved : saved.period;
  const config = useMemo(() => (period === saved.period ? saved : { ...saved, period }), [saved, period]);
  const { data, isPending, error } = useChartData(config, scope, context);
  const { updateChart, duplicateChart, removeChart, moveChart } = useDashboardMutations();
  const queryClient = useQueryClient();
  const view = useRef<HTMLDivElement>(null);
  const printView = useRef<HTMLDivElement>(null);
  // Drawn off screen at the size of an export while it is made.
  const [printSize, setPrintSize] = useState<{ width: number; height: number } | null>(null);
  const description = describeChart(config, context);

  // The dashboard export asks every chart for its image.
  useEffect(() => {
    const registry = captures.current;
    registry.set(chart.id, async ({ scheme, render, frame }) => {
      if (!view.current || !data) throw new Error(`« ${chart.label} » n’est pas encore affiché.`);
      const legend = data.series.length > 1 ? data.series : [];
      if (!render) return { title: chart.label, description, image: await chartPng(view.current, chart.label, legend, { scheme, frame }) };
      if (data.empty) throw new Error(`« ${chart.label} » est vide.`);
      setPrintSize(render);
      try {
        const element = await drawnChart(() => printView.current);
        return { title: chart.label, description, image: await chartPng(element, chart.label, legend, { scheme, frame }) };
      } finally {
        setPrintSize(null);
      }
    });
    return () => void registry.delete(chart.id);
  }, [captures, chart.id, chart.label, data, description]);

  // The chart as a PDF (light colors, page format).
  const { run: exportPdf, loading: exportingPdf } = useAsyncAction(async () => {
    const capture = captures.current.get(chart.id);
    if (!capture) return;
    const image = await capture({ scheme: 'light', render: PRINT_SIZE });
    await downloadChartsPdf({ title: chart.label, subtitle: `${dashboardLabel} · exporté le ${fmt.exportDateTime(new Date())}`, charts: [image] });
  });
  // The data of the chart as a PDF table.
  const { run: exportTablePdf, loading: exportingTable } = useAsyncAction(async () => {
    if (data) await downloadChartTablePdf(chartTable(data, config), chart.label, `${dashboardLabel} · ${description}`);
  });
  const exporting = exportingPdf || exportingTable;

  /**
   * Exports the chart as a PDF (light colors, page format), or asks the settings of an image (colors,
   * orientation, ratio, size) and exports it.
   * @param {'png' | 'pdf'} format Format.
   * @returns {void}
   */
  const exportChart = (format: 'png' | 'pdf') => {
    const capture = captures.current.get(chart.id);
    if (!capture) return;
    if (format === 'png') {
      openFormPanel(
        `Exporter « ${chart.label} » en image`,
        (close) => (
          <ImageExportForm
            onDone={close}
            onExport={(settings) => {
              const frame = { width: settings.width, height: settings.height };
              return capture({ scheme: settings.scheme, frame, render: chartSizeFor(frame, data && data.series.length > 1 ? data.series.length : 0) })
                .then((image) => download(image.image, fileName(`${dashboardLabel} — ${chart.label}`, 'png')))
                .catch(onMutationError);
            }}
          />
        ),
        { panelId: `export-image-${chart.id}` },
      );
      return;
    }
    void exportPdf();
  };

  /**
   * Asks for confirmation before deleting the chart.
   * @returns {void}
   */
  const confirmDelete = () => {
    confirmDestructive({
      title: 'Supprimer le graphique',
      risks: `Le graphique « ${chart.label} » sera supprimé définitivement. Les données affichées ne sont pas modifiées.`,
      run: () => removeChart.mutateAsync(chart.id),
      done: 'Graphique supprimé.',
    });
  };

  return (
    <Paper withBorder radius="md" p="md" shadow={handle?.dragging ? 'md' : undefined}>
      <Stack gap="sm">
        <Group justify="space-between" wrap="nowrap" align="flex-start">
          {!readOnly && handle && <DragHandle item={chart.label} {...handle} />}
          {/* On a narrow card, the period goes under the title (the title stays readable). */}
          <Group gap="xs" wrap="wrap" align="flex-start" style={{ minWidth: 0, flex: 1 }}>
            <Stack gap={0} style={{ minWidth: 'min(12rem, 100%)', flex: '1 1 12rem' }}>
              <Text fw={600} truncate>
                {chart.label}
              </Text>
              <Text size="xs" c="dimmed" truncate>
                {description}
                {data && ` · ${countLabel(config, data.taskCount)}`}
              </Text>
            </Stack>
            {movable && <ChartPeriodNav chart={chart.label} part={periodPartNames(saved)?.of} saved={saved.period} shown={config.period} onChange={setMoved} />}
          </Group>
          <ActionsMenu
            name={chart.label}
            loading={exporting}
            items={[
              // An archived dashboard: its charts are read only.
              ...(readOnly
                ? []
                : ([
                    { label: 'Modifier', icon: <PencilSimpleIcon aria-hidden />, onClick: () => onEdit() },
                    {
                      label: 'Renommer',
                      icon: <TextAaIcon aria-hidden />,
                      onClick: () =>
                        openLabelForm('Renommer le graphique', {
                          initial: chart.label,
                          schema: chartLabelSchema,
                          submitLabel: 'Renommer',
                          onSubmit: (label) => updateChart.mutateAsync({ id: chart.id, input: { label } }),
                        }),
                    },
                    // Saved at once, then its editor opens.
                    rowMenuEntry(
                      duplicateRowsAction([chart], {
                        duplicate: (source) => duplicateChart.mutateAsync(source.id),
                        done: 'Graphique dupliqué.',
                        open: (id) => {
                          const copy = cachedItem(queryClient, dashboardsKey, id, (dashboards: Dashboard[]) => dashboards.flatMap((dashboard) => dashboard.charts));
                          if (copy) onEdit(copy);
                        },
                      }),
                    ),
                    {
                      label: chart.wide ? 'Demi-largeur' : 'Pleine largeur',
                      icon: <ArrowsHorizontalIcon aria-hidden />,
                      onClick: () => updateChart.mutate({ id: chart.id, input: { wide: !chart.wide } }, ON_ERROR),
                    },
                    ...moveEntries(index, count, (to) => moveChart.mutate({ id: chart.id, index: to }, ON_ERROR)),
                    {
                      label: 'Déplacer vers…',
                      icon: <ArrowBendUpRightIcon aria-hidden />,
                      onClick: () =>
                        openFormPanel(`Déplacer « ${chart.label} »`, (close) => <TransferChartForm chart={chart} scope={scope} context={context} onDone={close} />, {
                          panelId: `transfer-chart-${chart.id}`,
                        }),
                    },
                    'divider',
                  ] satisfies RowMenuEntry[])),
              { label: 'Exporter en image…', icon: <FileImageIcon aria-hidden />, disabled: !data || data.empty, onClick: () => exportChart('png') },
              { label: 'Exporter en PDF', icon: <FilePdfIcon aria-hidden />, disabled: !data || data.empty, onClick: () => exportChart('pdf') },
              {
                label: 'Exporter les données (CSV)',
                icon: <TableIcon aria-hidden />,
                disabled: !data || data.empty,
                onClick: () => data && downloadChartCsv(chartTable(data, config), `${dashboardLabel} — ${chart.label}`),
              },
              {
                label: 'Exporter les données (PDF)',
                icon: <TableIcon aria-hidden />,
                disabled: !data || data.empty,
                onClick: () => void exportTablePdf(),
              },
              ...(readOnly ? [] : [{ label: 'Supprimer', icon: <TrashIcon aria-hidden />, danger: true, onClick: confirmDelete }]),
            ]}
          />
        </Group>
        {error ? <ErrorAlert>{error.message}</ErrorAlert> : isPending || !data ? <BlockSkeleton height={12} /> : <ChartView ref={view} config={config} data={data} height={288} />}
        {printSize &&
          data &&
          createPortal(
            <div aria-hidden style={{ position: 'fixed', left: -printSize.width * 3, top: 0, width: printSize.width, pointerEvents: 'none' }}>
              <ChartView ref={printView} config={config} data={data} height={printSize.height} />
            </div>,
            document.body,
          )}
      </Stack>
    </Paper>
  );
}

/** Empty state of a section without dashboard: what its charts can follow. */
const EMPTY_MESSAGES: Record<DashboardSection, string> = {
  GENERAL: 'Aucun tableau de bord. Créez-en un pour suivre vos indicateurs : tâches fermées par semaine, vélocité par sprint, burndown, charge par assigné…',
  TREASURY: 'Aucun tableau de bord. Créez-en un pour suivre votre trésorerie : entrées et sorties par mois, dépenses par catégorie, solde…',
  ACCOUNTING: 'Aucun tableau de bord. Créez-en un pour suivre votre facturation : chiffre d’affaires par mois, par client, reste dû…',
};

interface DashboardBoardProps {
  /** Project whose records (sub-projects included) are charted, or null for every record. */
  projectId: string | null;
  /**
   * Section of the dashboards: general, or the one of the treasury or accounting page (no project; its charts on its
   * source only). Optional. Default = GENERAL.
   */
  section?: DashboardSection;
  /** What is charted ("Tous les projets", project label), for the exports. */
  title: string;
  /** The project is archived: its dashboards are read only with it (their exports only). Optional. Default = false. */
  archived?: boolean;
}

/**
 * Dashboards of a scope: tabs (created, renamed, reordered by drag and drop or from their menu, archived, restored,
 * deleted), grid of charts, chart editor, exports of one chart (PNG, PDF) or of a whole dashboard (PDF). A new chart
 * is chosen by its source (tasks, invoicing, treasury, budgets; those of a treasury section; none to choose in an
 * accounting section), or among the charts the section offers (« Budget et réel » in the treasury).
 * Archived dashboards are hidden until « Afficher les archivés », read only with their charts; those of an archived
 * project too, and none is added to it.
 * @param {DashboardBoardProps} props Component props.
 * @returns {JSX.Element} Board.
 */
export function DashboardBoard({ projectId, title, section = 'GENERAL', archived = false }: DashboardBoardProps) {
  const scope = useMemo<DashboardsScope>(() => ({ section, projectId }), [section, projectId]);
  // The sources of the charts of a treasury or accounting section (the first one by default); no invoicing in a personal workspace.
  const onlySource = SECTION_SOURCES[section]?.[0];
  const { perso } = useActiveWorkspace();
  const newSources = offeredSources(section, perso, 'tasks');
  const proposed = proposedCharts(section);
  const { context, isPending: contextPending } = useTaskContext();
  const { data: dashboards, isPending, error } = useDashboards(scope);
  const mutations = useDashboardMutations();
  const captures: Captures = useRef(new Map());
  const setArchived = useSetArchived('DASHBOARD', [dashboardsKey]);
  // Archived dashboards: hidden until asked, read only (their charts with them).
  const all = dashboards ?? [];
  const { shown: tabs, toggle: archivedToggle } = useArchivedToggle(all);
  const [current, select] = useTabParam('dashboard', tabs);

  /**
   * Moves a dashboard among the others (an archived one stays in place).
   * @param {string} id Dashboard id.
   * @param {number} target Target index among the tabs shown.
   * @returns {void}
   */
  const moveTab = (id: string, target: number) => {
    if (archived || all.find((dashboard) => dashboard.id === id)?.archived) {
      notifyError(ARCHIVED_MESSAGE);
      return;
    }
    // The index among every dashboard of the scope, the archived ones hidden included.
    const index = all.findIndex((dashboard) => dashboard.id === tabs[target]?.id);
    if (index >= 0) mutations.move.mutate({ id, index }, ON_ERROR);
  };

  /**
   * Asks for a dashboard name, then creates or renames it.
   * @param {Dashboard} [dashboard] Dashboard to rename. Optional.
   * @returns {void}
   */
  const askLabel = (dashboard?: Dashboard) =>
    openLabelForm(dashboard ? 'Renommer le tableau de bord' : 'Nouveau tableau de bord', {
      initial: dashboard?.label ?? (dashboards?.length ? '' : 'KPI'),
      schema: dashboardLabelSchema,
      placeholder: 'KPI, Sprint, Mensuel…',
      submitLabel: dashboard ? 'Renommer' : 'Créer',
      onSubmit: (label) =>
        dashboard ? mutations.rename.mutate({ id: dashboard.id, label }, ON_ERROR) : mutations.create.mutate({ label, ...scope }, { onSuccess: (id) => select(id), onError: onMutationError }),
    });

  /**
   * Asks for confirmation before deleting a dashboard.
   * @param {Dashboard} dashboard Dashboard.
   * @returns {void}
   */
  const confirmDelete = (dashboard: Dashboard) => {
    confirmDestructive({
      title: 'Supprimer le tableau de bord',
      risks: `« ${dashboard.label} » et ${countWith(dashboard.charts.length, 'graphique', ['son', 'ses'])} seront supprimés définitivement. Les données affichées ne sont pas modifiées.`,
      run: () => mutations.remove.mutateAsync(dashboard.id),
      done: 'Tableau de bord supprimé.',
    });
  };

  /**
   * Opens the chart editor, for a chart or a new chart of a source.
   * @param {DashboardChart} [chart] Chart to edit. Optional.
   * @param {ChartSource} [source] Source of a new chart. Optional. Default = the first source of the section, or tasks.
   * @param {ChartValues} [offered] Chart offered as it is (`proposedCharts`), for a new one. Optional.
   * @returns {void}
   */
  const openEditor = (chart?: DashboardChart, source: ChartSource = onlySource ?? 'tasks', offered?: ChartValues) => {
    if (!context || !current) return;
    openFormPanel(
      chart ? 'Modifier le graphique' : 'Nouveau graphique',
      (close) => <ChartEditor dashboardId={current.id} chart={chart} source={source} proposed={offered} scope={scope} context={context} onDone={close} />,
      { size: 'lg' },
    );
  };

  // Every chart of the dashboard in one PDF, one chart per page.
  const { run: exportDashboard, loading: exporting } = useAsyncAction(async () => {
    if (!current) return;
    const charts = await Promise.all(
      current.charts
        .map((chart) => captures.current.get(chart.id))
        .filter((capture) => capture !== undefined)
        .map((capture) => capture({ scheme: 'light', render: PRINT_SIZE })),
    );
    await downloadChartsPdf({ title: `${title} — ${current.label}`, subtitle: `${countOf(charts.length, 'graphique')} · exporté le ${fmt.exportDateTime(new Date())}`, charts });
  });

  if (error) {
    return <ErrorAlert>{error.message}</ErrorAlert>;
  }
  if (isPending || contextPending || !context) return <BlockSkeleton height={14} />;

  if (!tabs.length || !current) {
    return (
      <Stack gap="md">
        <ActionsRow>
          <ShowArchivedSwitch {...archivedToggle} />
          {!archived && (
            <ActionButton icon={<PlusIcon aria-hidden />} onClick={() => askLabel()}>
              Nouveau tableau de bord
            </ActionButton>
          )}
        </ActionsRow>
        <EmptyState
          icon={<ChartBarIcon aria-hidden />}
          message={archived ? 'Aucun tableau de bord.' : EMPTY_MESSAGES[section]}
        />
      </Stack>
    );
  }

  return (
    <Stack gap="md">
      <Group justify="space-between" wrap="wrap" gap="sm">
        <SortableTabs
          items={tabs}
          value={current.id}
          onChange={select}
          onMove={moveTab}
          name={(dashboard) => dashboard.label}
          label={(dashboard) => (
            <Group gap={6} wrap="nowrap">
              {dashboard.label}
              {dashboard.archived && <ArchivedBadge size="xs" />}
            </Group>
          )}
          actions={(dashboard) =>
            // Of an archived project: read only, nothing changes. Archived: read only.
            archived
              ? []
              : [
                  ...(dashboard.archived ? [] : [{ label: 'Renommer', icon: <PencilSimpleIcon aria-hidden />, onClick: () => askLabel(dashboard) }]),
                  archiveEntry({ archived: dashboard.archived, type: 'Tableau de bord', label: dashboard.label }, setArchived, dashboard.id),
                ]
          }
          onDelete={archived ? undefined : confirmDelete}
          add={archived ? undefined : { label: 'Nouveau tableau de bord', onClick: () => askLabel() }}
        />
        {/* The new chart at the far right. */}
        <Group gap="xs" ml="auto">
          <ShowArchivedSwitch {...archivedToggle} />
          <ActionButton priority="secondary" icon={<FilePdfIcon aria-hidden />} loading={exporting} disabled={current.charts.length === 0} onClick={() => void exportDashboard()}>
            Exporter en PDF
          </ActionButton>
          <ActionButton
            icon={<PlusIcon aria-hidden />}
            disabled={archived || current.archived}
            // A single source (accounting section): a chart of it, no menu. Otherwise its sources, then the charts offered.
            {...(newSources.length === 1 && !proposed.length
              ? { onClick: () => openEditor() }
              : {
                  menu: [
                    ...newSources.map((source) => ({ label: NEW_CHART_SOURCES[source].label, icon: NEW_CHART_SOURCES[source].icon, onClick: () => openEditor(undefined, source) })),
                    ...(proposed.length ? [{ section: 'Graphiques proposés' }] : []),
                    ...proposed.map((offered) => ({ label: offered.label, icon: <ChartBarIcon aria-hidden />, onClick: () => openEditor(undefined, offered.config.source, offered) })),
                  ],
                })}
          >
            Nouveau graphique
          </ActionButton>
        </Group>
      </Group>

      {current.archived && !archived && <ArchivedNotice>Tableau de bord archivé : restaurez-le pour le modifier.</ArchivedNotice>}
      {current.charts.length === 0 ? (
        <EmptyState icon={<ChartBarIcon aria-hidden />} message="Ce tableau de bord n’a pas encore de graphique." />
      ) : (
        // The dropped chart moves to its new place.
        <SortableGrid
          cols={{ base: 1, lg: 2 }}
          onMove={(id, _, index) => !archived && !current.archived && mutations.moveChart.mutate({ id, index }, ON_ERROR)}
          items={current.charts.map((chart, chartIndex) => ({
            id: chart.id,
            wide: chart.wide,
            node: (
              <ChartCard
                chart={chart}
                index={chartIndex}
                count={current.charts.length}
                scope={scope}
                context={context}
                dashboardLabel={`${title} — ${current.label}`}
                captures={captures}
                onEdit={(edited = chart) => openEditor(edited)}
                readOnly={archived || current.archived}
              />
            ),
          }))}
        />
      )}
    </Stack>
  );
}
