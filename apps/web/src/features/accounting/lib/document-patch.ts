import type { AccountingDocumentInput } from '@ordo/shared';
import type { QueryKey } from '@tanstack/react-query';
import { reloadingNothing, touchedKeys } from '../../../lib/mutation';
import { accountingQueryKey, timeQueryKey, TREASURY_ENTRY_KEYS, treasuryProjectionKey } from '../../../lib/query-keys';

/**
 * Queries a change of some fields of a document reloads besides the document written from its answer: its texts,
 * mentions, service, contact, deposit and the days of its service, nothing; the time it bills, the times and the
 * accounting; the others (client, project, dates, lines, discount, VAT), the accounting (what is due, the treasury).
 * @param {Partial<AccountingDocumentInput>} input Fields sent.
 * @returns {QueryKey[]} Keys.
 */
export function documentTouchedKeys(input: Partial<AccountingDocumentInput>): QueryKey[] {
  return touchedKeys(
    input,
    {
      ...reloadingNothing([
        'label',
        'introduction',
        'referenceLabel',
        'referenceValue',
        'conclusion',
        'paymentTerms',
        'paymentMethods',
        'lateInterest',
        'billingSchedule',
        'otherMentions',
        'showBankDetails',
        'serviceId',
        'contactId',
        'serviceStart',
        'serviceEnd',
        'depositType',
        'depositValue',
      ]),
      timeEntryIds: [accountingQueryKey, timeQueryKey],
    },
    [accountingQueryKey],
  );
}


/**
 * Queries a change of some fields of an imported document reloads besides the document written from its answer: its
 * note and file, nothing; its number, label and free client name, the projection (its items) and the entries that
 * settle it (their settlements show it); the others (type, dates, client, project, totals, settled), what is due (the
 * accounting, the treasury).
 * @param {Record<string, unknown>} input Fields sent.
 * @returns {QueryKey[]} Keys.
 */
export function importedTouchedKeys(input: Record<string, unknown>): QueryKey[] {
  const shown = [treasuryProjectionKey, ...TREASURY_ENTRY_KEYS];
  return touchedKeys(input, { ...reloadingNothing(['note']), number: shown, label: shown, clientName: shown }, [accountingQueryKey]);
}
