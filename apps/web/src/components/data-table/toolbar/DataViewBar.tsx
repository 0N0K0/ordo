import { Group, Select, Stack, Switch } from '@mantine/core';
import { GROUP_PERIODS, SCALE_LABELS, type GroupPeriod } from '@ordo/shared';
import { FileCsvIcon, FilePdfIcon } from '@phosphor-icons/react';
import { BulkHint } from '../selection/BulkHint';
import type { ReactNode } from 'react';
import { useAsyncAction } from '../../../hooks/use-async-action';
import { FieldsFilterBuilder } from '../../filters/FilterBuilder';
import { countConditions } from '../../filters/filter-meta';
import { ViewTabs } from '../views/ViewTabs';
import { SortPanel } from './SortPanel';
import { DataColumnsPanel } from './ColumnsPanel';
import { columnFilter, groupableColumns, tableFilterFields } from '../table/table-engine';
import { downloadTableCsv, downloadTablePdf, viewExport, type ExportRows, type TableExport } from '../table/table-export';
import { TableOptions, TableToolbar, ToolbarFilter, ToolbarSort } from './TableToolbar';
import type { DataView } from '../views/use-data-view';
import { ActionButton } from '../../actions/ActionButton';
import { ShowArchivedSwitch } from '../../filters/ShowArchivedSwitch';
import { TABLE_BAR_ATTRIBUTE, TABLE_SCROLLER_ATTRIBUTE } from '../table/sticky-head';
import { usePublishedHeight } from '../../../hooks/use-published-height';
import classes from './DataViewBar.module.css';

/** Names of the periods of a grouping on a date. */
const PERIOD_LABELS: Record<GroupPeriod, string> = { DAY: SCALE_LABELS.day, WEEK: SCALE_LABELS.week, MONTH: SCALE_LABELS.month, QUARTER: SCALE_LABELS.quarter, YEAR: SCALE_LABELS.year };

/**
 * CSV and PDF buttons of the exports of a table.
 * @param {{ table: () => TableExport<R>, disabled?: boolean }} props Component props: what is exported (built on a click), nothing to export.
 * @returns {JSX.Element} Buttons.
 */
function ExportButtons<R>({ table, disabled = false }: { table: () => TableExport<R>; disabled?: boolean }) {
  const pdf = useAsyncAction(() => downloadTablePdf(table()));
  return (
    <Group gap="xs" grow>
      <ActionButton priority="secondary" icon={<FileCsvIcon aria-hidden />} disabled={disabled} onClick={() => downloadTableCsv(table())}>
        CSV
      </ActionButton>
      <ActionButton priority="secondary" icon={<FilePdfIcon aria-hidden />} disabled={disabled} loading={pdf.loading} onClick={() => pdf.run()}>
        PDF
      </ActionButton>
    </Group>
  );
}

/**
 * CSV and PDF buttons of the exports of a table of saved views (what it shows: the current view, its groups, its totals).
 * @param {{ view: DataView<R>, subtitle?: string, rows?: ExportRows<R> }} props Component props: view, what is exported (else the name of the view), keys and tree of the rows as the table shows them.
 * @returns {JSX.Element} Buttons.
 */
function TableExportButtons<R>({ view, subtitle, rows }: { view: DataView<R>; subtitle?: string; rows?: ExportRows<R> }) {
  return (
    <ExportButtons
      disabled={view.rows.length === 0}
      table={() => viewExport(view, subtitle, rows)}
    />
  );
}

/**
 * Where the height of a bar is published: on the page for a bar of the page itself, nowhere for one in a panel, a modal
 * or the scrolling area of another table.
 * @param {HTMLElement} bar Bar.
 * @returns {HTMLElement | null} The page, or null.
 */
function pageBarTarget(bar: HTMLElement): HTMLElement | null {
  return bar.closest('main') && !bar.closest(`[${TABLE_SCROLLER_ATTRIBUTE}]`) ? document.documentElement : null;
}

export interface DataViewBarProps<R> {
  view: DataView<R>;
  /** Placeholder of the search. Optional. Default = « Rechercher ». */
  searchLabel?: string;
  /** Buttons after the tabs of the views (« Nouveau »…). Optional. */
  actions?: ReactNode;
  /** Tools of the toolbar, after the filters and sorts. Optional. */
  tools?: ReactNode;
  /** More display options, under the groups. Optional. */
  displayOptions?: ReactNode;
  /** More exports, under CSV and PDF. Optional. */
  exports?: ReactNode;
  /** What the order without sort is. Optional. */
  manualText?: string;
  /** Its rows show as a tree: the option to show them flat, the choice of the column of the tree. Optional. Default = false. */
  tree?: boolean;
  /** Keys and tree of its rows, as its table shows them (given by `DataTable`): its exports follow them. Optional. Default = the keys of the view, flat. */
  exportRows?: ExportRows<R>;
}

/**
 * Views and tools of a table, the same on every table (as on the tasks): the tabs of its saved views, then its
 * toolbar — search, filters on its columns, sorts, its tools, and its options (unsaved changes, groups, columns, CSV
 * and PDF exports). It sticks at the top of the page (or of the panel) while it scrolls, the rows passing under it,
 * with a loose density.
 * @param {DataViewBarProps<R>} props Component props.
 * @returns {JSX.Element} Bar.
 */
export function DataViewBar<R>({
  view,
  searchLabel = 'Rechercher',
  actions,
  tools,
  displayOptions,
  exports,
  manualText = 'Sans tri : l’ordre choisi à la main (glissez les lignes), sinon celui du tableau.',
  tree = false,
  exportRows,
}: DataViewBarProps<R>) {
  const { config, views } = view;
  const sortable = view.columns.filter((column) => column.sortValue);
  const groupable = groupableColumns(view.columns);
  // Its whole height, what the page keeps above a field reached from the keyboard (styles/scroll.css): a bar of the
  // page only, not one in a panel, a modal or another table (it does not stick over the page).
  const ref = usePublishedHeight<HTMLDivElement>('--onoko-table-bar-height', { target: pageBarTarget });
  // The lists open in the panel: rendered in a portal, a click in them would close it.
  const inPanel = { withinPortal: false } as const;
  return (
    // At the top of the page (or of the panel) while it scrolls, the header of its table just under it (useStickyHead).
    <Stack ref={ref} gap="sm" className={classes.bar} {...{ [TABLE_BAR_ATTRIBUTE]: true }}>
      <Group justify="space-between" gap="sm" wrap="nowrap" align="flex-end">
        <div style={{ minWidth: 0, flex: 1 }}>
          <ViewTabs state={views} />
        </div>
        {view.archivedToggle && <ShowArchivedSwitch {...view.archivedToggle} />}
        {actions}
      </Group>
      {config && (
        <TableToolbar
          search={{ value: config.search, onChange: (search) => view.change((current) => ({ ...current, search })), placeholder: searchLabel }}
          options={
            <TableOptions
              dirty={views.dirty}
              onSave={views.save}
              onRevert={views.revert}
              footer={{ shown: config.footer !== null, onChange: (shown) => view.change((current) => ({ ...current, footer: shown ? (current.footer ?? {}) : null })) }}
              display={
                <>
                  {groupable.length > 0 && (
                    <Select
                      // eslint-disable-next-line no-restricted-syntax -- the group-by of the view itself.
                      label="Grouper par"
                      placeholder="Aucun groupe"
                      data={groupable.map((column) => ({ value: column.id, label: column.label }))}
                      value={view.groupColumn?.id ?? null}
                      onChange={(groupBy) => view.change((current) => ({ ...current, groupBy }))}
                      clearable
                      comboboxProps={inPanel}
                    />
                  )}
                  {view.groupColumn && columnFilter(view.groupColumn)?.kind === 'date' && (
                    <Select
                      label="Période"
                      data={GROUP_PERIODS.map((value) => ({ value, label: PERIOD_LABELS[value] }))}
                      value={config.groupPeriod}
                      onChange={(groupPeriod) => groupPeriod && view.change((current) => ({ ...current, groupPeriod: groupPeriod as GroupPeriod }))}
                      allowDeselect={false}
                      comboboxProps={inPanel}
                    />
                  )}
                  {tree && <Switch label="Sous-éléments à plat" checked={config.flat} onChange={(event) => view.change((current) => ({ ...current, flat: event.currentTarget.checked }))} />}
                  {displayOptions}
                </>
              }
              columns={<DataColumnsPanel columns={view.columns} layout={view.layout} onLayoutChange={view.setLayout} defaultLayout={view.newViewLayout} tree={tree} inPopover />}
              exports={
                <>
                  <TableExportButtons view={view} rows={exportRows} />
                  {exports}
                </>
              }
            />
          }
        >
          <ToolbarFilter count={countConditions(config.filter)} opened={view.filterOpened} onOpenedChange={view.setFilterOpened}>
            <FieldsFilterBuilder filter={config.filter} fields={tableFilterFields(view.columns)} onChange={(filter) => view.change((current) => ({ ...current, filter }))} />
          </ToolbarFilter>
          {sortable.length > 0 && (
            <ToolbarSort count={view.sorting.length}>
              <SortPanel
                sorting={view.sorting}
                onChange={view.setSorting}
                keys={sortable.map((column) => column.id)}
                labels={Object.fromEntries(sortable.map((column) => [column.id, column.label]))}
                manualText={manualText}
                hint="Astuce : cliquez sur un en-tête de colonne pour trier, Maj + clic pour ajouter un niveau."
              />
            </ToolbarSort>
          )}
          {tools}
        </TableToolbar>
      )}
      <BulkHint selection={view.selection} labelOf={view.bulkLabel} onClear={() => view.setSelection(null)} />
    </Stack>
  );
}
