import type { TreasuryBudgetInput, TreasuryEntryInput } from '@ordo/shared';
import type { QueryKey } from '@tanstack/react-query';
import { reloadingNothing, touchedKeys } from '../../../api/mutation';
import {
  accountingDocumentKey,
  accountingQueryKey,
  birthdaysQueryKey,
  TREASURY_ENTRY_KEYS,
  treasuryBudgetChartKey,
  treasuryBudgetsKey,
  treasuryLoansKey,
  treasuryProjectionKey,
  treasurySettingsKey,
} from '../../../api/query-keys';
import type { RelationValues } from '../api';

/**
 * Queries a change of some fields of an entry reloads besides the entry written from its answer: its label, the
 * projection and the entries showing it as a link (lists, forecasts, search, one entry); its payer, the projection and
 * the settings (the entries of a counterparty); its method, the settings (the entries of a method) and the open
 * documents (their payments show it); its project, note, link, value date and supporting documents, nothing; the
 * others (account, dates, amount, status, repetition, category, split, links, documents settled), what follows the
 * balances, the budgets and the documents (every accounting query).
 * @param {Partial<TreasuryEntryInput>} input Fields sent.
 * @returns {QueryKey[]} Keys.
 */
export function entryTouchedKeys(input: Partial<TreasuryEntryInput>): QueryKey[] {
  return touchedKeys(
    input,
    {
      label: [treasuryProjectionKey, ...TREASURY_ENTRY_KEYS],
      clientId: [treasuryProjectionKey, treasurySettingsKey],
      counterpartyId: [treasuryProjectionKey, treasurySettingsKey],
      methodId: [treasurySettingsKey, accountingDocumentKey],
      ...reloadingNothing(['projectId', 'note', 'url', 'valueDate', 'libraryDocumentIds', 'projectResourceIds']),
    },
    [accountingQueryKey],
  );
}

/**
 * Queries a change of some fields of a budget reloads: the budgets and their comparison, and the rows of the budget
 * charts; its member, relation or categories, the settings too (the budgets of a relation or of a category, counted).
 * @param {Partial<TreasuryBudgetInput>} input Fields sent.
 * @returns {QueryKey[]} Keys.
 */
export function budgetTouchedKeys(input: Partial<TreasuryBudgetInput>): QueryKey[] {
  return touchedKeys(
    input,
    {
      memberId: [treasuryBudgetsKey, treasuryBudgetChartKey, treasurySettingsKey],
      relationId: [treasuryBudgetsKey, treasuryBudgetChartKey, treasurySettingsKey],
      categoryIds: [treasuryBudgetsKey, treasuryBudgetChartKey, treasurySettingsKey],
    },
    [treasuryBudgetsKey, treasuryBudgetChartKey],
  );
}

/**
 * Queries a change of some fields of a relation reloads besides the relation written in the settings: its note,
 * addresses and phones, nothing; its name, the birthdays and the loans showing it; its birthday or its contributor,
 * what follows the people (`people`).
 * @param {Partial<RelationValues>} input Fields sent.
 * @param {readonly QueryKey[]} people What a change of a person reloads (accounting, tasks, projects, slot conditions).
 * @returns {QueryKey[]} Keys.
 */
export function relationTouchedKeys(input: Partial<RelationValues>, people: readonly QueryKey[]): QueryKey[] {
  return touchedKeys(input, { ...reloadingNothing(['note', 'emails', 'phones']), name: [birthdaysQueryKey, treasuryLoansKey] }, people);
}
