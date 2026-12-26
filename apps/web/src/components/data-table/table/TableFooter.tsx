import { Stack, Table, Text, UnstyledButton } from '@mantine/core';
import { ActionsMenu } from '../../actions/ActionsMenu';
import type { TableAggregate } from '@ordo/shared';
import { CaretDownIcon } from '@phosphor-icons/react';
import { useMemo } from 'react';
import { footerTotals, TOTAL_LABELS, type ColumnTotal } from './column-total';
import { columnAlign, type ColumnAlign, type ShownColumn } from './data-table';
import { ACTIONS_COLUMN, withPinStyle, type CellPin } from './column-pinning';
import classes from './DataTable.module.css';

/** Text alignment of a total under a column, as its cells. */
const TEXT_ALIGN: Record<ColumnAlign, 'left' | 'center' | 'right'> = { start: 'left', center: 'center', end: 'right' };

/** Alignment of the parts of a total, as its column. */
const STACK_ALIGN: Record<ColumnAlign, 'flex-start' | 'center' | 'flex-end'> = { start: 'flex-start', center: 'center', end: 'flex-end' };

interface TableFooterProps<R> {
  shown: ShownColumn<R>[];
  rows: R[];
  /** Total chosen under each column. */
  totals: Record<string, TableAggregate>;
  onChange: (totals: Record<string, TableAggregate>) => void;
  /** Cells before and after the columns. */
  before: number;
  after: number;
  /** A row counting in no total (a draft): left out. Optional. Default = every row counts. */
  uncounted?: (row: R) => boolean;
  /** Attributes of the cells of a pinned column (the cell after the columns: the actions), aligned on those of the rows. Optional. Default = none pinned. */
  pinOf?: (id: string) => CellPin;
  /** Attributes of the cell before the columns, pinned as the cells it spans. Optional. Default = not pinned. */
  leadPin?: CellPin;
}

/** A part that is the result of the parts above it (a balance): under a rule. */
const NET_STYLE = { borderTop: '1px solid var(--mantine-color-default-border)', alignSelf: 'stretch' } as const;

/**
 * No pinned cell.
 * @returns {CellPin} Attributes.
 */
const NO_PIN = (): CellPin => ({});

/**
 * A total written, its parts one under the other (one per currency, money in, money out and their balance), aligned as
 * its column; a part that is the result of the others (`net`) under a rule, in bold.
 * @param {{ column: ShownColumn<R>, chosen: TableAggregate, total: ColumnTotal }} props Column, total chosen, the total.
 * @returns {JSX.Element} Total.
 */
function TotalText<R>({ column, chosen, total }: { column: ShownColumn<R>; chosen: TableAggregate; total: ColumnTotal }) {
  const align = columnAlign(column);
  return (
    <Stack component="span" gap={0} align={STACK_ALIGN[align]}>
      {total.parts.map((part, index) => (
        <Text
          // eslint-disable-next-line no-restricted-syntax -- parts of a total, read only: their place is their key.
          key={index}
          span
          size="sm"
          ff={column.numeric ? 'monospace' : undefined}
          fw={total.values[index]?.net ? 700 : undefined}
          ta={TEXT_ALIGN[align]}
          style={total.values[index]?.net ? NET_STYLE : undefined}
        >
          {index === 0 && (
            <Text span size="xs" c="dimmed">
              {TOTAL_LABELS[chosen]}{' '}
            </Text>
          )}
          {part}
        </Text>
      ))}
    </Stack>
  );
}

/**
 * Footer of a table: under each column that has values, the total chosen in place in a menu (« Total » before any):
 * count of the rows with a value; sum, average or median of its numbers when it has some; over the rows kept by the
 * filters, those counting in no total aside (`uncounted`: a draft). Each group repeats the totals chosen under its
 * rows (GroupFooter).
 * @param {TableFooterProps<R>} props Component props.
 * @returns {JSX.Element} Footer.
 */
export function TableFooter<R>({ shown, rows, totals, onChange, before, after, pinOf = NO_PIN, leadPin = {}, uncounted }: TableFooterProps<R>) {
  const cells = useMemo(() => footerTotals(shown, rows, totals, uncounted), [shown, rows, totals, uncounted]);
  return (
    <Table.Tfoot>
      <Table.Tr style={{ borderTop: '1px solid var(--mantine-color-default-border)' }} className={classes.footerRow}>
        {before > 0 && <Table.Th colSpan={before} {...leadPin} />}
        {cells.map(({ column, chosen, total }) => {
          if (!total) return <Table.Th key={column.id} {...pinOf(column.id)} />;
          const options = (['count', ...(total.numeric ? (['sum', 'avg', 'median'] as const) : [])] as TableAggregate[]).map((value) => ({ value, label: TOTAL_LABELS[value] }));
          return (
            <Table.Th key={column.id} ta={TEXT_ALIGN[columnAlign(column)]} fw={500} {...pinOf(column.id)}>
              <ActionsMenu
                about={`total de « ${column.label} »`}
                position="bottom-start"
                target={
                  <UnstyledButton aria-label={`Total de « ${column.label} »`} style={{ whiteSpace: 'nowrap' }}>
                    {chosen ? (
                      <TotalText column={column} chosen={chosen} total={total} />
                    ) : (
                      <Text span size="xs" c="dimmed">
                        Total <CaretDownIcon aria-hidden style={{ verticalAlign: 'middle' }} />
                      </Text>
                    )}
                  </UnstyledButton>
                }
                items={[
                  ...options.map((option) => ({ label: option.label, checked: chosen === option.value, onClick: () => onChange({ ...totals, [column.id]: option.value }) })),
                  chosen && {
                    label: 'Aucun',
                    checked: false,
                    onClick: () => {
                      const next = { ...totals };
                      delete next[column.id];
                      onChange(next);
                    },
                  },
                ]}
              />
            </Table.Th>
          );
        })}
        {after > 0 && <Table.Th colSpan={after} {...pinOf(ACTIONS_COLUMN)} />}
      </Table.Tr>
    </Table.Tfoot>
  );
}

/**
 * Footer of a group of rows, under its last row: the totals chosen in the footer of the table (chosen there only), over
 * the rows of the group (a group of a tree of groups: those of its sub-groups too), read only; nothing while no total is
 * chosen. Its totals are computed again only when its rows, the columns or the totals chosen change.
 * @param {Omit<TableFooterProps<R>, 'onChange'> & { label: string, trProps?: Record<string, unknown> }} props Columns, rows of the group, totals, cells around, name of the group, props of its row.
 * @returns {JSX.Element | null} Row.
 */
export function GroupFooter<R>({
  shown,
  rows,
  totals,
  before,
  after,
  label,
  trProps,
  pinOf = NO_PIN,
  leadPin = {},
  uncounted,
}: Omit<TableFooterProps<R>, 'onChange'> & { label: string; trProps?: Record<string, unknown> }) {
  const cells = useMemo(() => footerTotals(shown, rows, totals, uncounted), [shown, rows, totals, uncounted]);
  if (!cells.some(({ chosen, total }) => chosen && total)) return null;
  return (
    <Table.Tr {...trProps} className={classes.footerRow} aria-label={`Totaux de « ${label} »`}>
      {before > 0 && <Table.Td colSpan={before} {...leadPin} />}
      {cells.map(({ column, chosen, total }) => (
        <Table.Td key={column.id} ta={TEXT_ALIGN[columnAlign(column)]} {...withPinStyle(pinOf(column.id), { whiteSpace: 'nowrap' })}>
          {chosen && total && <TotalText column={column} chosen={chosen} total={total} />}
        </Table.Td>
      ))}
      {after > 0 && <Table.Td colSpan={after} {...pinOf(ACTIONS_COLUMN)} />}
    </Table.Tr>
  );
}
