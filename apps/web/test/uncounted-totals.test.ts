import { describe, expect, it } from 'vitest';
import { footerTotals } from '../src/components/data-table/table/column-total';
import type { ShownColumn } from '../src/components/data-table/table/data-table';
import { exportLines } from '../src/components/data-table/table/table-export';

/** A row of the tests: an effort, a draft or not. */
type Line = { effort: number; draft: boolean };

/** Column of the efforts. */
const EFFORT: ShownColumn<Line> = { id: 'effort', label: 'Effort', size: 100, width: 100, sortValue: (line) => line.effort, text: (line) => String(line.effort) };

const LINES: Line[] = [
  { effort: 2, draft: false },
  { effort: 5, draft: true },
  { effort: 3, draft: false },
];

describe('totals of the footers: the rows counting in no total (drafts) left out', () => {
  it('sum and count over the rows that count', () => {
    const uncounted = (line: Line) => line.draft;
    expect(footerTotals([EFFORT], LINES, { effort: 'sum' }, uncounted)[0].total?.parts).toEqual(['5']);
    expect(footerTotals([EFFORT], LINES, { effort: 'count' }, uncounted)[0].total?.parts).toEqual(['2']);
    expect(footerTotals([EFFORT], LINES, { effort: 'sum' })[0].total?.parts).toEqual(['10']);
  });

  it('the export writes the same total', () => {
    const lines = exportLines({ title: 'T', subtitle: '', columns: [EFFORT], items: [], rows: LINES, grouped: false, footer: { effort: 'sum' }, uncounted: (line) => line.draft });
    const total = lines.find((line) => line.kind === 'total');
    expect(total?.kind === 'total' && total.totals[0].total?.parts).toEqual(['5']);
  });
});
