import { describe, expect, it } from 'vitest';
import { meetsCondition, type FilterConditionOf } from '@ordo/shared';
import { monthColumn, withMonthChoices } from '../src/components/data-table/table/month-column';
import type { DataColumn } from '../src/components/data-table/table/data-table';

/** A row dated by a day or an instant (none: no date). */
type Row = { id: string; at: string | null };

const COLUMNS = [monthColumn<Row>('month', 'Mois', (row) => row.at)];

// The last evening of November in Paris is already 1 December in Paris time, not in UTC; 30 November at 23:30 UTC too.
const ROWS: Row[] = [
  { id: 'october', at: '2026-10-15' },
  { id: 'november', at: '2026-11-30' },
  { id: 'december-night', at: '2026-11-30T23:30:00Z' },
  { id: 'december', at: '2026-12-31' },
  { id: 'january', at: '2027-01-01T00:30:00+01:00' },
  { id: 'none', at: null },
];

/**
 * Ids of the rows kept by one condition on the month, today given: their month as the column reads it, checked as
 * every filter of a table (`meetsCondition`, applied by `filterRows`).
 * @param {string} operator Operator.
 * @param {FilterConditionOf<string>['value']} value Value.
 * @param {string} today Today in Paris (YYYY-MM-DD).
 * @returns {string[]} Ids.
 */
function kept(operator: string, value: FilterConditionOf<string>['value'], today: string): string[] {
  const filter = COLUMNS[0].filter;
  if (!filter || filter.kind !== 'month') throw new Error('Filtre de mois attendu.');
  const condition: FilterConditionOf<string> = { type: 'condition', id: 'c', field: 'month', operator, value };
  return ROWS.filter((row) => meetsCondition(condition, { kind: 'month', value: filter.value(row) }, today)).map((row) => row.id);
}

describe('the « Mois » column filtered by month (Paris time)', () => {
  it('the current month: an instant on the evening of the 30th (UTC) is in December in Paris', () => {
    expect(kept('current', null, '2026-12-01')).toEqual(['december-night', 'december']);
    expect(kept('current', null, '2026-12-31')).toEqual(['december-night', 'december']);
  });

  it('the previous and the next month, across a year', () => {
    expect(kept('previous', null, '2026-12-08')).toEqual(['november']);
    expect(kept('next', null, '2026-12-08')).toEqual(['january']);
    expect(kept('previous', null, '2027-01-01')).toEqual(['december-night', 'december']);
  });

  it('past and to come: before or after the current month, not it nor the rows without date', () => {
    expect(kept('past', null, '2026-12-08')).toEqual(['october', 'november']);
    expect(kept('future', null, '2026-12-08')).toEqual(['january']);
  });

  it('one of / none of the months chosen; empty', () => {
    expect(kept('in', ['2026-10', '2027-01'], '2026-12-08')).toEqual(['october', 'january']);
    expect(kept('notIn', ['2026-12'], '2026-12-08')).toEqual(['october', 'november', 'january', 'none']);
    expect(kept('isEmpty', null, '2026-12-08')).toEqual(['none']);
  });
});

describe('the « Mois » column shows its month', () => {
  it('in its cell and its text, in Paris time; empty without date', () => {
    const [column] = COLUMNS;
    expect(ROWS.map((row) => column.cell?.(row))).toEqual(['Octobre 2026', 'Novembre 2026', 'Décembre 2026', 'Décembre 2026', 'Janvier 2027', '']);
    expect(ROWS.map((row) => column.text?.(row))).toEqual(ROWS.map((row) => column.cell?.(row)));
  });
});

describe('the months a month filter offers', () => {
  it('those of the rows, once each, in date order, named « Novembre 2026 »', () => {
    const [column] = withMonthChoices(COLUMNS, ROWS);
    expect(column.filter && column.filter.kind === 'month' ? column.filter.options : null).toEqual([
      { value: '2026-10', label: 'Octobre 2026' },
      { value: '2026-11', label: 'Novembre 2026' },
      { value: '2026-12', label: 'Décembre 2026' },
      { value: '2027-01', label: 'Janvier 2027' },
    ]);
  });

  it('a table without month filter keeps its columns as they are', () => {
    const columns: DataColumn<Row>[] = [{ id: 'label', label: 'Libellé', size: 200, text: (row) => row.id }];
    expect(withMonthChoices(columns, ROWS)[0]).toBe(columns[0]);
  });
});
