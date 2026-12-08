import { splitAmounts, splitPayers } from '@ordo/shared';
import { parseTaggedKey, taggedKey } from '../../../lib/tagged-key';
import type { AnyEntry, Choice } from './entry-env';

/** Payer or payee offered: a client or a counterparty. */
interface PayerSource {
  id: string;
  name: string;
  archived: boolean;
}

/**
 * Payers and payees of an entry, by group (clients, then counterparties), the archived ones flagged; empty groups left out.
 * @param {readonly PayerSource[]} clients Clients.
 * @param {readonly PayerSource[]} counterparties Counterparties.
 * @returns {{ group: string, items: Choice[] }[]} Groups.
 */
export function payerGroups(clients: readonly PayerSource[], counterparties: readonly PayerSource[]): { group: string; items: Choice[] }[] {
  return [
    { group: 'Clients', items: clients.map((client) => ({ value: taggedKey('client', client.id), label: client.name, archived: client.archived })) },
    { group: 'Tiers', items: counterparties.map((counterparty) => ({ value: taggedKey('tiers', counterparty.id), label: counterparty.name, archived: counterparty.archived })) },
  ].filter((group) => group.items.length);
}

/**
 * Key of the payer or payee of an entry.
 * @param {{ clientId?: string | null, counterpartyId?: string | null }} entry Entry.
 * @returns {string | null} "client:<id>", "tiers:<id>" or null.
 */
export const payerKey = (entry: { clientId?: string | null; counterpartyId?: string | null }) =>
  entry.clientId ? taggedKey('client', entry.clientId) : entry.counterpartyId ? taggedKey('tiers', entry.counterpartyId) : null;

/**
 * Keys of the payers or payees of an entry (`splitPayers`): its own; split, those of its lines (the entry's for a line
 * without one, and for what they leave).
 * @param {AnyEntry} entry Entry.
 * @returns {(string | null)[]} Keys (null: none).
 */
export const entryPayerKeys = (entry: AnyEntry): (string | null)[] =>
  splitPayers(
    payerKey(entry),
    entry.lines.map((line) => (line.counterpartyId ? taggedKey('tiers', line.counterpartyId) : null)),
    splitAmounts(entry.amount, entry.lines).remainder,
  );

/**
 * Payer or payee chosen in a select, from its key.
 * @param {string | null} key "client:<id>", "tiers:<id>" or null.
 * @returns {{ clientId: string | null, counterpartyId: string | null }} Client or counterparty.
 */
export const payerOfKey = (key: string | null): { clientId: string | null; counterpartyId: string | null } => {
  const parsed = parseTaggedKey(key);
  return { clientId: parsed?.tag === 'client' ? parsed.id : null, counterpartyId: parsed?.tag === 'tiers' ? parsed.id : null };
};
