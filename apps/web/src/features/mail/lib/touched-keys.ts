import type { MailAccountFormValues, MailSearchInput } from '@ordo/shared';
import type { QueryKey } from '@tanstack/react-query';
import { reloadingNothing, touchedKeys } from '../../../api/mutation';
import { mailQueryKey, mailSearchResultsKey } from '../../../api/query-keys';

/**
 * Queries a change of some settings of a mail account reloads besides the account written from its answer: its label,
 * address, sender name and « Envoyés », nothing; its connection (servers, logins, passwords), every mail view (its
 * folders and mails, read again on its server).
 * @param {Partial<MailAccountFormValues>} input Settings sent.
 * @returns {QueryKey[]} Keys.
 */
export function mailAccountTouchedKeys(input: Partial<MailAccountFormValues>): QueryKey[] {
  return touchedKeys(input, reloadingNothing(['label', 'email', 'displayName', 'saveSent']), [mailQueryKey]);
}

/**
 * Queries a change of some fields of a search folder reloads besides the folder written from its answer: its label,
 * nothing; a criterion, the mails it finds.
 * @param {Partial<MailSearchInput>} input Fields sent.
 * @returns {QueryKey[]} Keys.
 */
export function mailSearchTouchedKeys(input: Partial<MailSearchInput>): QueryKey[] {
  return touchedKeys(input, reloadingNothing(['label']), [mailSearchResultsKey]);
}
