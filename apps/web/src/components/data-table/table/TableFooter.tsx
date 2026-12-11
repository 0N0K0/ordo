import { Stack, Table, Text, UnstyledButton } from '@mantine/core';
import { ActionsMenu } from '../../actions/ActionsMenu';
import type { TableAggregate } from '@ordo/shared';
import { CaretDownIcon } from '@phosphor-icons/react';
import { useMemo } from 'react';
import { columnTotal, type ColumnTotal } from './column-total';
import { columnAlign, type ColumnAlign, type ShownColumn } from './data-table';

/** Text alignment of a total under a column, as its cells. */
const TEXT_ALIGN: Record<ColumnAlign, 'left' | 'center' | 'right'> = { start: 'left', center: 'center', end: 'right' };

/** Alignment of the parts of a total, as its column. */
const STACK_ALIGN: Record<ColumnAlign, 'flex-start' | 'center' | 'flex-end'> = { start: 'flex-start', center: 'center', end: 'flex-end' };

const LABELS: Record<TableAggregate, string> = { count: 'Compte', sum: 'Somme', avg: 'Moyenne', median: 'Médiane' };

interface TableFooterProps<R> {
  shown: ShownColumn<R>[];
  rows: R[];
  /** Total chosen under each column. */
  totals: Record<string, TableAggregate>;
  onChange: (totals: Record<string, TableAggregate>) => void;
  /** Cells before and after the columns. */
  before: number;
  after: number;
}

/** Total under a column: its column, the total chosen, and the total over the rows (null: nothing under it). */
interface FooterTotal<R> {
  column: ShownColumn<R>;
  chosen: TableAggregate | undefined;
  total: ColumnTotal | null;
}

/**
 * Totals under the columns of a footer, each computed once: none under a column without values (selection,
 * handles…) or whose values do not add up (`noTotal`).
 * @param {ShownColumn<R>[]} shown Columns.
 * @param {R[]} rows Rows totalled.
 * @param {Record<string, TableAggregate>} totals Totals chosen.
 * @returns {FooterTotal<R>[]} Totals, in the order of the columns.
 */
function footerTotals<R>(shown: ShownColumn<R>[], rows: R[], totals: Record<string, TableAggregate>): FooterTotal<R>[] {
  return shown.map((column) => {
    const chosen = totals[column.id];
    return { column, chosen, total: (!column.sortValue && !column.text) || column.noTotal ? null : columnTotal(column, rows, chosen) };
  });
}

/**
 * A total written, its parts one under the other (one per currency, money in and money out), aligned as its column.
 * @param {{ column: ShownColumn<R>, chosen: TableAggregate, parts: readonly string[] }} props Column, total chosen, its parts.
 * @returns {JSX.Element} Total.
 */
function TotalText<R>({ column, chosen, parts }: { column: ShownColumn<R>; chosen: TableAggregate; parts: readonly string[] }) {
  return (
    <Stack component="span" gap={0} align={STACK_ALIGN[columnAlign(column)]}>
      {parts.map((part, index) => (
        // eslint-disable-next-line no-restricted-syntax -- parts of a total, read only: their place is their key.
        <Text key={index} span size="sm" ff={column.numeric ? 'monospace' : undefined}>
          {index === 0 && (
            <Text span size="xs" c="dimmed">
              {LABELS[chosen]}{' '}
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
 * filters. Each group repeats the totals chosen under its rows (GroupFooter).
 * @param {TableFooterProps<R>} props Component props.
 * @returns {JSX.Element} Footer.
 */
export function TableFooter<R>({ shown, rows, totals, onChange, before, after }: TableFooterProps<R>) {
  const cells = useMemo(() => footerTotals(shown, rows, totals), [shown, rows, totals]);
  return (
    <Table.Tfoot>
      <Table.Tr style={{ borderTop: '1px solid var(--mantine-color-default-border)' }} bg="var(--mantine-color-default-hover)">
        {before > 0 && <Table.Th colSpan={before} />}
        {cells.map(({ column, chosen, total }) => {
          if (!total) return <Table.Th key={column.id} />;
          const options = (['count', ...(total.numeric ? (['sum', 'avg', 'median'] as const) : [])] as TableAggregate[]).map((value) => ({ value, label: LABELS[value] }));
          return (
            <Table.Th key={column.id} ta={TEXT_ALIGN[columnAlign(column)]} fw={500}>
              <ActionsMenu
                about={`total de « ${column.label} »`}
                position="bottom-start"
                target={
                  <UnstyledButton aria-label={`Total de « ${column.label} »`} style={{ whiteSpace: 'nowrap' }}>
                    {chosen ? (
                      <TotalText column={column} chosen={chosen} parts={total.parts} />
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
        {after > 0 && <Table.Th colSpan={after} />}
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
export function GroupFooter<R>({ shown, rows, totals, before, after, label, trProps }: Omit<TableFooterProps<R>, 'onChange'> & { label: string; trProps?: Record<string, unknown> }) {
  const cells = useMemo(() => footerTotals(shown, rows, totals), [shown, rows, totals]);
  if (!cells.some(({ chosen, total }) => chosen && total)) return null;
  return (
    <Table.Tr {...trProps} bg="var(--mantine-color-default-hover)" aria-label={`Totaux de « ${label} »`}>
      {before > 0 && <Table.Td colSpan={before} />}
      {cells.map(({ column, chosen, total }) => (
        <Table.Td key={column.id} ta={TEXT_ALIGN[columnAlign(column)]} style={{ whiteSpace: 'nowrap' }}>
          {chosen && total && <TotalText column={column} chosen={chosen} parts={total.parts} />}
        </Table.Td>
      ))}
      {after > 0 && <Table.Td colSpan={after} />}
    </Table.Tr>
  );
}
