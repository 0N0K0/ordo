import type { TreasuryBudgetInput, TreasuryEntryInput, TreasuryEntryLineInput } from '@ordo/shared';
import type { QueryKey } from '@tanstack/react-query';
import { reloadingNothing, touchedKeys } from '../../../api/mutation';
import {
  accountingDocumentKey,
  accountingQueryKey,
  birthdaysQueryKey,
  TREASURY_ENTRY_KEYS,
  treasuryBudgetChartKey,
  treasuryBudgetsKey,
  treasuryCardDebitsKey,
  treasuryLoansKey,
  treasuryProjectionKey,
  treasurySettingsKey,
} from '../../../api/query-keys';
import type { RelationValues } from '../api';

/**
 * Queries a change of some fields of an entry reloads besides the entry written from its answer: its label, the
 * projection, the loans (its loan lines) and the entries showing it as a link (lists, forecasts, search, one entry); its payer, the projection and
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
      label: [treasuryProjectionKey, treasuryLoansKey, ...TREASURY_ENTRY_KEYS],
      clientId: [treasuryProjectionKey, treasurySettingsKey],
      counterpartyId: [treasuryProjectionKey, treasurySettingsKey],
      methodId: [treasurySettingsKey, accountingDocumentKey],
      ...reloadingNothing(['projectId', 'note', 'url', 'valueDate', 'libraryDocumentIds', 'projectResourceIds']),
    },
    [accountingQueryKey],
  );
}

/** What the money of a line follows: the projection (an entry by context), the budgets and their charts, the loans, the debits of the cards (what an occurrence still expects). */
const LINE_MONEY_KEYS: readonly QueryKey[] = [treasuryProjectionKey, treasuryBudgetsKey, treasuryBudgetChartKey, treasuryLoansKey, treasuryCardDebitsKey];

/**
 * Queries a change of some fields of a line of a split reloads besides its entry written from the answer (never the
 * accounts nor the documents: the amount of the entry stays): its amount (unit, value) or day, what follows its money;
 * its beneficiary, loan, categories or context, the same and the settings (the lines of a relation, of a category, of
 * a context, counted); its label, the loans showing it; its project, counterparty, link and supporting documents,
 * nothing; its links to other movements, the movements (they show it linked) and what follows its money (a link
 * compensates). A line linked to other movements (`linked`), or of an entry whose « Non réparti » is linked: its label
 * or its amount reloads the movements too (they show it).
 * @param {Partial<TreasuryEntryLineInput>} input Fields sent.
 * @param {boolean} linked The line or its entry is linked to other movements.
 * @returns {QueryKey[]} Keys.
 */
export function lineTouchedKeys(input: Partial<TreasuryEntryLineInput>, linked: boolean): QueryKey[] {
  const shown = linked ? TREASURY_ENTRY_KEYS : [];
  const money = [...LINE_MONEY_KEYS, ...shown];
  const counted = [...LINE_MONEY_KEYS, treasurySettingsKey];
  return touchedKeys(
    input,
    {
      label: [treasuryLoansKey, ...shown],
      mode: money,
      value: money,
      date: money,
      memberId: counted,
      relationId: counted,
      loan: counted,
      categoryIds: counted,
      contextId: counted,
      linkedLineIds: [...TREASURY_ENTRY_KEYS, ...LINE_MONEY_KEYS],
      linkedEntryIds: [...TREASURY_ENTRY_KEYS, ...LINE_MONEY_KEYS],
      ...reloadingNothing(['projectId', 'counterpartyId', 'url', 'libraryDocumentIds', 'projectResourceIds']),
    },
    [...counted, ...shown],
  );
}

/**
 * Queries a line added to a split or removed from it reloads besides its entry: what follows its money, the settings
 * (its relation, categories and context count it) and, when it or its entry is linked to other movements, the
 * movements.
 * @param {boolean} linked The line or its entry is linked to other movements.
 * @returns {QueryKey[]} Keys.
 */
export function lineSetTouchedKeys(linked: boolean): QueryKey[] {
  return [...LINE_MONEY_KEYS, treasurySettingsKey, ...(linked ? TREASURY_ENTRY_KEYS : [])];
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
