import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { EntryLinesTable } from '../../src/features/treasury/components/EntryLinesTable';
import type { EntryEnv } from '../../src/features/treasury/hooks/use-entry-env';
import type { AnyEntry } from '../../src/features/treasury/lib/entry-env';
import type { LineRow } from '../../src/features/treasury/lib/treasury-columns';
import { Themed } from './themed';

// The split unfolded under an occurrence of a forecast with an amount of its own (« modifiée »): its lines (those of
// the series) counted on the amount of the occurrence, as the parts expected when it is realized (`pendingParts`).

vi.mock('../../src/features/workspaces/api', () => ({ useActiveWorkspace: () => ({ perso: false }) }));
vi.mock('../../src/features/treasury/api', () => ({
  useEntryLineMutations: () => ({ add: { mutateAsync: vi.fn() }, update: { mutateAsync: vi.fn() }, remove: { mutateAsync: vi.fn() } }),
  useTreasuryMutations: () => ({ updateEntry: { mutateAsync: vi.fn() } }),
}));
vi.mock('../../src/features/treasury/hooks/use-settings-items', () => ({ useCategoryCreator: () => vi.fn() }));
vi.mock('../../src/features/treasury/hooks/use-pointing', () => ({ usePointedRows: () => ({ cell: () => null, action: vi.fn() }) }));
// The view keeps the lines it is given.
vi.mock('../../src/components/data-table/views/use-data-view', () => ({ useDataView: ({ rows }: { rows: LineRow[] }) => ({ rows }) }));
// The table shows the amount of each line, and its toolbar.
vi.mock('../../src/components/data-table/table/DataTable', () => ({
  DataTable: ({ view, bar }: { view: { rows: LineRow[] }; bar: { tools: ReactNode } }) => (
    <div>
      {view.rows.map((row) => (
        <span key={row.index} data-testid="line">
          {row.amount}
        </span>
      ))}
      {bar.tools}
    </div>
  ),
}));

/** A forecast of −100 € split into −30 € and 50 %. */
const SERIES = {
  id: 'rent',
  status: 'FORECAST',
  accountId: 'account',
  date: '2026-12-05',
  valueDate: '2026-12-05',
  label: 'Loyer',
  amount: -100,
  categoryIds: [],
  linkedEntries: [],
  linkedByLines: [],
  documents: [],
  allocations: [],
  lines: [
    { id: 'fixed', mode: 'AMOUNT', value: -30, categoryIds: [], documents: [], linkedLines: [], linkedEntries: [], loan: false },
    { id: 'half', mode: 'PERCENT', value: 50, categoryIds: [], documents: [], linkedLines: [], linkedEntries: [], loan: false },
  ],
} as unknown as AnyEntry;

const ENV = { settings: undefined, accounts: [], paths: new Map(), payers: [], payerNames: new Map(), projects: [], projectLabels: new Map(), documents: [] } as unknown as EntryEnv;

/**
 * The split of the series, unfolded under a row of this amount.
 * @param {number} [amount] Amount of the row. Optional. Default = that of the series.
 * @returns {{ lines: number[], rest: string | null }} Amounts of the lines and the « Non réparti » shown.
 */
function shown(amount?: number) {
  render(
    <Themed>
      <EntryLinesTable entry={SERIES} env={ENV} amount={amount} />
    </Themed>,
  );
  return { lines: screen.getAllByTestId('line').map((line) => Number(line.textContent)), rest: screen.queryByText(/Non réparti/)?.textContent ?? null };
}

describe('split unfolded under an occurrence « modifiée » of a forecast', () => {
  it('under the series: its percentages and « Non réparti » of the amount of the series', () => {
    const { lines, rest } = shown();
    expect(lines).toEqual([-30, -50]);
    expect(rest).toMatch(/−20,00/);
  });

  it('under an occurrence of −120 €: of the amount of the occurrence', () => {
    const { lines, rest } = shown(-120);
    expect(lines).toEqual([-30, -60]);
    expect(rest).toMatch(/−30,00/);
  });
});
