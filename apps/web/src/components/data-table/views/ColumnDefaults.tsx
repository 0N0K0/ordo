import { Text } from '@mantine/core';
import type { ColumnLayout, TableColumnDefaults } from '@ordo/shared';
import { DataColumnsPanel } from '../toolbar/ColumnsPanel';
import type { DataColumn } from '../table/data-table';
import { ON_ERROR } from '../../feedback/notify';
import { SettingsSection } from '../../settings/SettingsSection';
import { useSetTableColumnDefaults, useTableColumnDefaults } from './api';

/** Height of the list of columns in the settings (12 steps of the vertical rhythm): a long list scrolls. */
const SETTINGS_COLUMNS_HEIGHT = 288;

/**
 * Columns chosen for new views from a layout of the panel, null when nothing is chosen (those of the app again).
 * @param {ColumnLayout} layout Layout of the panel.
 * @returns {TableColumnDefaults | null} Columns chosen, or null.
 */
function chosenDefaults({ columnOrder, hiddenColumns, pinnedColumns, treeColumn }: ColumnLayout): TableColumnDefaults | null {
  return columnOrder.length || pinnedColumns.length || treeColumn !== null ? { columnOrder, hiddenColumns, pinnedColumns, treeColumn } : null;
}

interface ColumnDefaultsProps<R> {
  /** Table whose new views start with these columns. */
  tableKey: string;
  /** Its columns, as the table has them. */
  columns: readonly DataColumn<R>[];
  /** Name of the table, in the title, when the settings hold several tables (« Mouvements »). Optional. Default = none. */
  label?: string;
  /** Its rows show as a tree: the column of its tree is chosen too. Optional. Default = false. */
  tree?: boolean;
}

/**
 * Columns new views of a data table of the workspace start with: those shown and their order, by drag and drop, those
 * pinned, and the column of its tree (a table of rows in a tree), in the panel of the columns of every table (its list
 * limited in height, scrolling); « Colonnes par défaut » gives back the app's. The views already made keep theirs. Shown
 * last in the settings of a page.
 * @param {ColumnDefaultsProps<R>} props Component props.
 * @returns {JSX.Element} Section.
 */
export function ColumnDefaults<R>({ tableKey, columns, label, tree = false }: ColumnDefaultsProps<R>) {
  const { data: defaults } = useTableColumnDefaults(tableKey);
  // eslint-disable-next-line no-restricted-syntax -- ColumnDefaults itself.
  const save = useSetTableColumnDefaults(tableKey);
  return (
    <SettingsSection title={label ? `Colonnes des nouvelles vues : ${label}` : 'Colonnes des nouvelles vues'}>
      <Text size="xs" c="dimmed">
        Colonnes affichées, leur ordre (glissez-déposez) et les colonnes figées{tree ? ', et la colonne de l’arbre,' : ''} quand une vue de ce tableau est créée. Les vues existantes gardent les leurs.
      </Text>
      {defaults && (
        <DataColumnsPanel
          columns={columns}
          layout={{ ...defaults, columnSizing: {} }}
          onLayoutChange={(layout) => save.mutate(chosenDefaults(layout), ON_ERROR)}
          tree={tree}
          // eslint-disable-next-line no-restricted-syntax -- ColumnDefaults itself.
          maxHeight={SETTINGS_COLUMNS_HEIGHT}
        />
      )}
    </SettingsSection>
  );
}
