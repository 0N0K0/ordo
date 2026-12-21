import type { ImapFlow } from 'imapflow';
import { describe, expect, it } from 'vitest';
import { DONE_KEYWORD, labelKeyword, uidsByKeywords } from '../src/services/mail/keywords';

// Mails « à traiter » / « traités » and by flag (`docs/business-rules/resources/mail.md`): read from the flags of the
// mails, case aside, never by IMAP SEARCH on a keyword (iCloud finds a mail marked done among those without it).

/**
 * A client whose open folder holds these mails and their flags.
 * @param {Record<number, string[]>} flags Flags by UID.
 * @returns {ImapFlow} Client.
 */
const folderOf = (flags: Record<number, string[]>): ImapFlow =>
  ({
    /**
     * The mails asked for, with their flags.
     * @param {number[]} uids UIDs.
     * @returns {AsyncGenerator<{ uid: number, flags: Set<string> }>} Mails.
     */
    async *fetch(uids: number[]) {
      for (const uid of uids) if (flags[uid]) yield { uid, flags: new Set(flags[uid]) };
    },
  }) as unknown as ImapFlow;

describe('uidsByKeywords', () => {
  const client = folderOf({ 1: ['\\Seen'], 2: ['\\Seen', '$ordodone'], 3: [DONE_KEYWORD, labelKeyword('l1')], 4: [] });

  it('done whatever the case the server keeps the keyword in (iCloud): left out of the mails to do', async () => {
    expect(await uidsByKeywords(client, [1, 2, 3, 4], (has) => !has(DONE_KEYWORD))).toEqual([1, 4]);
    expect(await uidsByKeywords(client, [1, 2, 3, 4], (has) => has(DONE_KEYWORD))).toEqual([2, 3]);
  });

  it('by flag, in the order given; nothing asked, nothing read', async () => {
    expect(await uidsByKeywords(client, [4, 3, 1], (has) => has(labelKeyword('l1')))).toEqual([3]);
    expect(await uidsByKeywords(client, [], () => true)).toEqual([]);
  });
});
