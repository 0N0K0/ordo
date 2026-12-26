import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { keptMailsKey, mailMessageKey, mailQueryKey, mailSearchesKey, PROJECT_MAIL_KEYS, projectMailsKey } from '../src/api/query-keys';

// A project or a client deleted reloads only the mail queries that hold what goes with it (search folders, mails of a
// project, copies kept in Ordo, the projects of a mail open), never the folders and unread counts of every box.

describe('PROJECT_MAIL_KEYS', () => {
  it('marks stale the search folders, the mails and kept copies of projects, a mail open, not the boxes', async () => {
    const client = new QueryClient();
    const keys = {
      searches: mailSearchesKey,
      projectMails: [...projectMailsKey, 'p1'],
      kept: [...keptMailsKey, 'p1'],
      message: [...mailMessageKey, { id: 'm1' }],
      unread: [...mailQueryKey, 'unread'],
      folders: [...mailQueryKey, 'folders', 'a1'],
    };
    for (const key of Object.values(keys)) client.setQueryData(key, []);
    await Promise.all(PROJECT_MAIL_KEYS.map((queryKey) => client.invalidateQueries({ queryKey })));
    const stale = Object.fromEntries(Object.entries(keys).map(([name, key]) => [name, client.getQueryState(key)?.isInvalidated]));
    expect(stale).toEqual({ searches: true, projectMails: true, kept: true, message: true, unread: false, folders: false });
  });
});
