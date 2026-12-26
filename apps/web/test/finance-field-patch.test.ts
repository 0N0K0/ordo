import { describe, expect, it, vi } from 'vitest';
import { documentTouchedKeys, importedTouchedKeys } from '../src/features/accounting/lib/document-patch';
import { entryPatch } from '../src/features/treasury/lib/entry-patch';
import { budgetTouchedKeys, entryTouchedKeys, relationTouchedKeys } from '../src/features/treasury/lib/touched-keys';
import { linesChange, type EntryValues } from '../src/features/treasury/lib/entry-values';
import { newSplitLine, type LineValues } from '../src/features/treasury/lib/lines';
import {
  accountingDocumentKey,
  accountingQueryKey,
  birthdaysQueryKey,
  tasksQueryKey,
  timeQueryKey,
  TREASURY_ENTRY_KEYS,
  treasuryBudgetChartKey,
  treasuryBudgetsKey,
  treasuryLoansKey,
  treasuryProjectionKey,
  treasurySettingsKey,
} from '../src/api/query-keys';


vi.mock('../src/features/workspaces/api', () => ({ useActiveWorkspace: () => ({}) }));

/** An actual entry of money out, not split, as its form edits it. */
const VALUES: EntryValues = {
  accountId: 'account',
  status: 'ACTUAL',
  date: '2026-11-02',
  valueDate: '2026-11-02',
  label: 'Courses',
  direction: 'OUT',
  amount: 40,
  categoryIds: [],
  contextId: null,
  methodId: null,
  cardId: null,
  debitMonth: null,
  clientId: null,
  counterpartyId: null,
  projectId: null,
  note: '',
  url: '',
  recurrence: null,
  allocations: [],
  linkedEntryIds: [],
  libraryDocumentIds: [],
  projectResourceIds: [],
  lines: [],
};

describe('patch of an entry from its panel or a cell: the fields changed only', () => {
  it('a label: the label alone', () => {
    expect(entryPatch({ label: 'Marché' }, VALUES)).toEqual({ label: 'Marché' });
  });

  it('an amount: signed by its direction', () => {
    expect(entryPatch({ amount: 50 }, VALUES)).toEqual({ amount: -50 });
  });

  it('its direction, not split: its amount signed again, its lines and categories left alone', () => {
    expect(entryPatch({ direction: 'IN' }, { ...VALUES, categoryIds: ['a'] })).toEqual({ amount: 40 });
  });

  it('its categories: the set alone, one field', () => {
    expect(entryPatch({ categoryIds: ['a', 'b'] }, VALUES)).toEqual({ categoryIds: ['a', 'b'] });
  });

  it('its context: the context alone', () => {
    expect(entryPatch({ contextId: 'holidays' }, VALUES)).toEqual({ contextId: 'holidays' });
  });

  it('split: its categories and context go to the lines that have none, the entry keeps none', () => {
    const own = newSplitLine({ value: 10, contextId: 'fair', categoryIds: ['b'] });
    const change = linesChange({ ...VALUES, categoryIds: ['a'], contextId: 'holidays' }, [newSplitLine({ value: 30 }), own], []);
    expect(change.lines?.map((line) => [line.categoryIds, line.contextId])).toEqual([
      [['a'], 'holidays'],
      [['b'], 'fair'],
    ]);
    expect([change.categoryIds, change.contextId]).toEqual([[], null]);
  });

  it('its direction, split: its lines as saved signed again with it', () => {
    const line: LineValues = {
      id: null,
      label: null,
      mode: 'AMOUNT',
      value: 10,
      memberId: null,
      relationId: null,
      loan: false,
      date: null,
      categoryIds: [],
      contextId: null,
      projectId: null,
      counterpartyId: null,
      url: '',
      libraryDocumentIds: [],
      projectResourceIds: [],
      linkedLineIds: [],
      linkedEntryIds: [],
      links: [],
    };
    // Money out before: its line of 10 € was sent as -10; money in now, as 10.
    expect(entryPatch({}, { ...VALUES, lines: [line] }).lines).toBeUndefined();
    const patch = entryPatch({ direction: 'IN' }, { ...VALUES, lines: [line] });
    expect(patch.amount).toBe(40);
    expect(patch.lines?.[0]?.value).toBe(10);
    expect(entryPatch({ direction: 'OUT' }, { ...VALUES, direction: 'IN', lines: [line] }).lines?.[0]?.value).toBe(-10);
  });

  it('its direction changed: all its lines turn round with it, a line the other way too (−100 = −120 + 20 → +100 = +120 − 20)', () => {
    const purchase = newSplitLine({ id: 'purchase', value: 120 });
    const refund = newSplitLine({ id: 'refund', value: -20 });
    const patch = entryPatch({ direction: 'IN' }, { ...VALUES, amount: 100, lines: [purchase, refund] });
    expect(patch.amount).toBe(100);
    expect(patch.lines?.map((item) => item.value)).toEqual([120, -20]);
  });

  it('made a forecast: its status, without documents settled nor repetition yet', () => {
    expect(entryPatch({ status: 'FORECAST', recurrence: null, allocations: [] }, VALUES)).toEqual({
      status: 'FORECAST',
      recurrence: null,
      exceptions: [],
      allocations: [],
    });
  });
});

describe('what a patch of a finance item reloads besides the item written from its answer', () => {
  it('an entry: its note nothing; its amount every accounting query', () => {
    expect(entryTouchedKeys({ note: 'Pain' })).toEqual([]);
    expect(entryTouchedKeys({ amount: -50 })).toEqual([accountingQueryKey]);
  });

  it('an entry label: the projection and the entries showing it as a link (lists, forecasts, search, one entry)', () => {
    expect(entryTouchedKeys({ label: 'Marché' })).toEqual([treasuryProjectionKey, treasuryLoansKey, ...TREASURY_ENTRY_KEYS]);
  });

  it('an entry method: the settings (its entries counted) and the open documents (their payments show it); its payer: the projection and the settings', () => {
    expect(entryTouchedKeys({ methodId: 'card' })).toEqual([treasurySettingsKey, accountingDocumentKey]);
    expect(entryTouchedKeys({ counterpartyId: 'bank', clientId: null })).toEqual([treasuryProjectionKey, treasurySettingsKey]);
  });

  it('a budget: the budgets and the budget charts; its member or relation, the settings too (the budgets of a relation counted)', () => {
    expect(budgetTouchedKeys({ amount: 300 })).toEqual([treasuryBudgetsKey, treasuryBudgetChartKey]);
    expect(budgetTouchedKeys({ relationId: 'granny', memberId: null })).toEqual([treasuryBudgetsKey, treasuryBudgetChartKey, treasurySettingsKey]);
    expect(budgetTouchedKeys({ categoryIds: ['a'] })).toEqual([treasuryBudgetsKey, treasuryBudgetChartKey, treasurySettingsKey]);
    // The rows of the budget charts are not under the key of the budgets (written from a budget saved).
    expect(treasuryBudgetChartKey.slice(0, treasuryBudgetsKey.length)).not.toEqual(treasuryBudgetsKey);
  });

  it('a relation: its note nothing; its name the birthdays and the loans; its birth date what follows the people', () => {
    const people = [accountingQueryKey, tasksQueryKey];
    expect(relationTouchedKeys({ note: 'Mercredi' }, people)).toEqual([]);
    expect(relationTouchedKeys({ name: 'Mamie' }, people)).toEqual([birthdaysQueryKey, treasuryLoansKey]);
    expect(relationTouchedKeys({ birthDate: '--03-12' }, people)).toEqual(people);
  });

  it('an imported document: its note nothing; its number the projection and the entries settling it', () => {
    expect(importedTouchedKeys({ note: 'Ancien' })).toEqual([]);
    expect(importedTouchedKeys({ number: 'F-2' })).toEqual([treasuryProjectionKey, ...TREASURY_ENTRY_KEYS]);
  });

  it('a document: its texts nothing; its lines the accounting; the time it bills the times too', () => {
    expect(documentTouchedKeys({ introduction: 'Bonjour' })).toEqual([]);
    expect(documentTouchedKeys({ lines: [] })).toEqual([accountingQueryKey]);
    expect(documentTouchedKeys({ timeEntryIds: ['time'] })).toEqual([accountingQueryKey, timeQueryKey]);
  });
});
