import { describe, expect, it, vi } from 'vitest';
import { withBudgetWritten, type BudgetChartRow, type TreasuryBudget } from '../src/features/treasury/api';
import type { TreasuryBudgetsQuery } from '../src/graphql/graphql';

vi.mock('../src/features/workspaces/api', () => ({ useActiveWorkspace: () => ({}) }));

/** A budget as the API gives it back once saved. */
const BUDGET: TreasuryBudget = { id: 'food', archived: false, draft: false, month: '2026-12', memberId: null, relationId: null, contextId: null, categoryIds: ['a'], amount: -300, repeatEvery: 1, repeatUntil: null };

describe('budget saved: written in the budgets queries only', () => {
  it('replaces the budget in a budgets query', () => {
    const data: TreasuryBudgetsQuery = { treasuryBudgets: [{ ...BUDGET, amount: -200 }], treasuryBudgetReport: [] };
    expect(withBudgetWritten(data, BUDGET).treasuryBudgets).toEqual([BUDGET]);
  });

  it('leaves another query (the rows of a budget chart) and an empty one as they are', () => {
    const rows: BudgetChartRow[] = [];
    expect(withBudgetWritten(rows, BUDGET)).toBe(rows);
    expect(withBudgetWritten(undefined, BUDGET)).toBeUndefined();
  });
});
