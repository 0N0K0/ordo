import { newTableViewConfig, viewColumnLayout, type TableAggregate, type TableColumnDefaults, type TableViewConfig } from '@ordo/shared';
import { isHidden, type DataColumn } from '../table/data-table';

/**
 * Footer a new view of a table starts with: the total chosen under some of its columns (column id → total), declared by
 * the feature next to its table (the « Somme » of its amounts and durations).
 */
export type StartFooter = Readonly<Record<string, TableAggregate>>;

/** What a start footer reads of a column: whether it is there, shown in a new view, and adds up. */
export type FooterColumn = Pick<DataColumn<unknown>, 'id' | 'locked' | 'hiddenByDefault' | 'noTotal'>;

/**
 * Configuration of a new view of a table (a first view, « Vue vierge »): the columns chosen for the table in the
 * workspace, the footer the table starts with — its totals under the columns the view shows (and that add up), none
 * when none is left: no empty footer —, then the settings of its own (a first view writing its footer keeps its own).
 * @param {readonly FooterColumn[]} columns Columns of the table.
 * @param {TableColumnDefaults | undefined} defaults Columns new views of the table start with, none for the app's.
 * @param {StartFooter | undefined} footer Footer of the table's new views, none for no footer.
 * @param {Partial<TableViewConfig>} [config] Settings of its own (a first view). Optional. Default = none.
 * @returns {TableViewConfig} Config.
 */
export function startViewConfig(columns: readonly FooterColumn[], defaults: TableColumnDefaults | undefined, footer: StartFooter | undefined, config: Partial<TableViewConfig> = {}): TableViewConfig {
  const made = newTableViewConfig(defaults, config);
  if ('footer' in config || !footer) return made;
  const layout = viewColumnLayout(made);
  const shown = Object.entries(footer).filter(([id]) => {
    const column = columns.find((item) => item.id === id);
    return column !== undefined && !column.noTotal && !isHidden(column, layout);
  });
  return { ...made, footer: shown.length ? Object.fromEntries(shown) : null };
}
