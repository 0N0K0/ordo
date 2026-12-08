import type { ImapFlow } from 'imapflow';

/** IMAP keyword of the "done" state. */
export const DONE_KEYWORD = '$OrdoDone';

/**
 * IMAP keyword of a flag.
 * @param {string} labelId Flag id.
 * @returns {string} Keyword.
 */
export const labelKeyword = (labelId: string) => `$Ordo_${labelId}`;

/**
 * Flag of a keyword, if it is one.
 * @param {string} keyword Keyword (servers may change its case).
 * @returns {string | null} Flag id.
 */
export const keywordLabel = (keyword: string) => (keyword.toLowerCase().startsWith('$ordo_') ? keyword.slice(6) : null);

/**
 * Whether the open folder takes any IMAP keyword (PERMANENTFLAGS with "\*").
 * @param {ImapFlow} client Client with a folder open.
 * @returns {boolean} Keywords kept by the server.
 */
export function takesKeywords(client: ImapFlow): boolean {
  const mailbox = client.mailbox;
  return Boolean(mailbox && typeof mailbox === 'object' && mailbox.permanentFlags?.has('\\*'));
}

/**
 * Message-IDs of messages of the open folder, by UID.
 * @param {ImapFlow} client Client with the folder open.
 * @param {number[]} uids UIDs.
 * @returns {Promise<Map<number, string>>} Message-IDs (messages without one left out).
 */
export async function messageIdsOf(client: ImapFlow, uids: number[]): Promise<Map<number, string>> {
  const ids = new Map<number, string>();
  if (!uids.length) return ids;
  for await (const message of client.fetch(uids, { uid: true, envelope: true }, { uid: true })) {
    const id = message.envelope?.messageId?.trim().replace(/^<|>$/g, '');
    if (id) ids.set(message.uid, id);
  }
  return ids;
}

/** Message-IDs looked for in one IMAP search. */
const IDS_PER_SEARCH = 25;

/**
 * UIDs of the messages of the open folder having one of these Message-IDs (their header searched, a few at a time:
 * one "or" per search).
 * @param {ImapFlow} client Client with the folder open.
 * @param {readonly string[]} messageIds Message-IDs (without angle brackets).
 * @returns {Promise<number[]>} UIDs found.
 */
export async function uidsByMessageIds(client: ImapFlow, messageIds: readonly string[]): Promise<number[]> {
  const uids = new Set<number>();
  for (let start = 0; start < messageIds.length; start += IDS_PER_SEARCH) {
    const headers = messageIds.slice(start, start + IDS_PER_SEARCH).map((id) => ({ header: { 'message-id': id } }));
    for (const uid of ((await client.search(headers.length > 1 ? { or: headers } : headers[0]!, { uid: true })) || []) as number[]) uids.add(uid);
  }
  return [...uids];
}
