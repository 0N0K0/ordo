import { countOf, plural } from '@ordo/shared';
import * as fmt from '../../../lib/format';

/** Pending GitHub comment deletions of the workspace, as the API gives them (`githubPendingCommentDeletions`). */
export type PendingDeletions = { count: number; oldestAt: string | Date; lastError?: string | null; attempts: number };

/**
 * Words of the pending GitHub comment deletions shown in Paramètres › GitHub: the title, since when they wait, and the
 * last error with its number of tries when one failed.
 * @param {PendingDeletions} pending Pending deletions.
 * @returns {{ title: string, since: string, error: string | null }} Words.
 */
export function pendingDeletionsText({ count, oldestAt, lastError, attempts }: PendingDeletions): { title: string; since: string; error: string | null } {
  return {
    title: `${countOf(count, 'suppression')} de commentaires en attente sur GitHub`,
    since: `Depuis le ${fmt.dateTime(oldestAt)} : ${plural(count, 'elle est réessayée', 'elles sont réessayées')} à chaque synchronisation.`,
    error: lastError ? `Dernière erreur (${countOf(attempts, 'essai')} en échec) : ${lastError}` : null,
  };
}
