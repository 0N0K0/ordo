import { describe, expect, it } from 'vitest';
import { categorySetKey, coversCategories, TOO_MANY_LINES, TREASURY_LINES_MAX, treasuryBudgetSchema, treasuryEntrySchema } from '../../src/accounting/treasury';

describe('categorySetKey: the same set, the same key', () => {
  it('whatever the order, each category once', () => {
    expect(categorySetKey(['b', 'a'])).toBe(categorySetKey(['a', 'b', 'a']));
  });

  it('another set, another key; none: empty', () => {
    expect(categorySetKey(['a'])).not.toBe(categorySetKey(['a', 'b']));
    expect(categorySetKey([])).toBe('');
  });
});

describe('coversCategories: a movement counts in a budget having all its categories', () => {
  it('a superset counts, the exact set too', () => {
    expect(coversCategories(['a', 'b', 'c'], ['a', 'b'])).toBe(true);
    expect(coversCategories(['b', 'a'], ['a', 'b'])).toBe(true);
  });

  it('a movement missing one of them does not count, nor one without categories', () => {
    expect(coversCategories(['a'], ['a', 'b'])).toBe(false);
    expect(coversCategories([], ['a'])).toBe(false);
  });

  it('a budget without categories covers nothing', () => {
    expect(coversCategories(['a'], [])).toBe(false);
  });
});

describe('treasury schemas: categories as a set', () => {
  const budget = { month: '2026-12', memberId: null, contextId: null, categoryIds: ['a'], amount: -200, repeatEvery: null, repeatUntil: null };

  it('a budget needs a category; its amount is signed, never zero', () => {
    expect(treasuryBudgetSchema.safeParse({ ...budget, categoryIds: [] }).success).toBe(false);
    expect(treasuryBudgetSchema.safeParse({ ...budget, amount: 0 }).success).toBe(false);
    expect(treasuryBudgetSchema.parse(budget).amount).toBe(-200);
    expect(treasuryBudgetSchema.parse({ ...budget, amount: 3000 }).amount).toBe(3000);
  });

  it('a category given twice is kept once', () => {
    expect(treasuryBudgetSchema.parse({ ...budget, categoryIds: ['a', 'b', 'a'] }).categoryIds).toEqual(['a', 'b']);
  });

  it('a split entry has no categories of its own', () => {
    const entry = {
      accountId: 'account',
      status: 'ACTUAL',
      date: '2026-12-01',
      valueDate: null,
      label: 'Courses',
      amount: -50,
      categoryIds: ['a'],
      methodId: null,
      clientId: null,
      counterpartyId: null,
      projectId: null,
      note: null,
      recurrence: null,
      allocations: [],
      linkedEntryIds: [],
      libraryDocumentIds: [],
      projectResourceIds: [],
      lines: [{ label: null, mode: 'AMOUNT', value: -50, memberId: null, categoryIds: ['a'], contextId: null }],
    } as const;
    const result = treasuryEntrySchema.safeParse(entry);
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path.join('.'))).toContain('categoryIds');
    expect(treasuryEntrySchema.safeParse({ ...entry, categoryIds: [] }).success).toBe(true);
    // Nor a context of its own: on its lines too.
    const withContext = treasuryEntrySchema.safeParse({ ...entry, categoryIds: [], contextId: 'holidays' });
    expect(withContext.error?.issues.map((issue) => [issue.path.join('.'), issue.message])).toEqual([['contextId', 'Décomposé : à préciser sur les lignes.']]);
  });
});

describe('size of a split', () => {
  it('takes up to TREASURY_LINES_MAX lines (500), refuses one more', () => {
    /**
     * An entry of −N € split in N lines of −1 €.
     * @param {number} count Number of lines.
     * @returns {object} Entry.
     */
    const split = (count: number) => ({
      accountId: 'account',
      status: 'ACTUAL',
      date: '2026-12-01',
      valueDate: null,
      label: 'Prélèvement carte',
      amount: -count,
      categoryIds: [],
      methodId: null,
      clientId: null,
      counterpartyId: null,
      projectId: null,
      note: null,
      recurrence: null,
      allocations: [],
      linkedEntryIds: [],
      libraryDocumentIds: [],
      projectResourceIds: [],
      lines: Array.from({ length: count }, () => ({ label: null, mode: 'AMOUNT', value: -1, memberId: null, categoryIds: [], contextId: null })),
    });
    expect(TREASURY_LINES_MAX).toBe(500);
    expect(treasuryEntrySchema.safeParse(split(TREASURY_LINES_MAX)).success).toBe(true);
    expect(treasuryEntrySchema.safeParse(split(TREASURY_LINES_MAX + 1)).error?.issues.map((issue) => issue.message)).toContain(TOO_MANY_LINES);
    expect(TOO_MANY_LINES).toBe('500 lignes maximum.');
  });
});
