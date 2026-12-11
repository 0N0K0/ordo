import { describe, expect, it } from 'vitest';
import { pendingDeletionsText } from '../src/features/github/lib/pending-deletions';

// Paramètres › GitHub: the pending GitHub comment deletions in words (docs/features/cross-cutting/github.md).

describe('pending GitHub comment deletions in words', () => {
  const oldestAt = '2026-12-10T13:05:00Z';

  it('one pending without error: no error line, singular', () => {
    expect(pendingDeletionsText({ count: 1, oldestAt, lastError: null, attempts: 0 })).toEqual({
      title: '1 suppression de commentaires en attente sur GitHub',
      since: 'Depuis le 10 déc. 2026, 14:05 : elle est réessayée à chaque synchronisation.',
      error: null,
    });
  });

  it('several pending with an error: the last error and its tries', () => {
    const text = pendingDeletionsText({ count: 3, oldestAt, lastError: 'GitHub a répondu 500.', attempts: 4 });
    expect(text.title).toBe('3 suppressions de commentaires en attente sur GitHub');
    expect(text.since).toBe('Depuis le 10 déc. 2026, 14:05 : elles sont réessayées à chaque synchronisation.');
    expect(text.error).toBe('Dernière erreur (4 essais en échec) : GitHub a répondu 500.');
  });
});
