import { afterCommit, inTransaction, prisma } from '../../db';
import { errorMessage } from '../../graphql/errors';
import { deleteComment } from '../core/comments';
import { deleteIssueComment } from './board';
import { githubToken, isGoneOnGithub, stopsSync } from './client';

/**
 * Deletes on GitHub the comments whose deletion is pending (all of them, or those given), the oldest first: a comment
 * deleted there, or already gone (`NOT_FOUND`), leaves the list; a failure is counted and kept on its row (its message),
 * the comment tried again at every later try, never given up; it is logged at its first failure and whenever its message
 * changes (a refusal that stays the same is not logged again at each try). A failure that would be the same for the others (GitHub out of reach,
 * token refused, rate limit, missing rights) stops there: the others wait for the next try.
 * @param {string} token Token.
 * @param {string[]} [githubCommentIds] Only these comments. Optional. Default = every pending one.
 * @returns {Promise<void>}
 */
export async function deletePendingGithubComments(token: string, githubCommentIds?: string[]): Promise<void> {
  const pending = await prisma.githubPendingCommentDeletion.findMany({
    where: githubCommentIds ? { githubCommentId: { in: githubCommentIds } } : {},
    orderBy: { createdAt: 'asc' },
  });
  for (const { githubCommentId, lastError } of pending) {
    try {
      await deleteIssueComment(token, githubCommentId);
    } catch (error) {
      if (!isGoneOnGithub(error)) {
        const message = errorMessage(error);
        await prisma.githubPendingCommentDeletion.updateMany({ where: { githubCommentId }, data: { attempts: { increment: 1 }, lastError: message } });
        if (message !== lastError) console.warn('Commentaire GitHub non supprimé : nouvel essai à la prochaine synchronisation.', { githubCommentId, error });
        if (stopsSync(error)) return;
        continue;
      }
    }
    await prisma.githubPendingCommentDeletion.deleteMany({ where: { githubCommentId } });
  }
}

/**
 * GitHub comments, among those given, whose deletion is pending in the current workspace: a sync never copies them
 * into Ordo again.
 * @param {string[]} githubCommentIds GitHub comments.
 * @returns {Promise<Set<string>>} Those pending deletion.
 */
export async function pendingGithubCommentDeletions(githubCommentIds: string[]): Promise<Set<string>> {
  if (githubCommentIds.length === 0) return new Set();
  const rows = await prisma.githubPendingCommentDeletion.findMany({ where: { githubCommentId: { in: githubCommentIds } }, select: { githubCommentId: true } });
  return new Set(rows.map((row) => row.githubCommentId));
}

/**
 * Deletes on GitHub the comment an Ordo comment deleted was synchronized with (a task's comment): its deletion is
 * written as pending in the current transaction, then tried in the background once it is committed (`afterCommit`).
 * Until GitHub has deleted it, every sync tries again first and never copies it back into Ordo.
 * @param {{ githubCommentId: string | null }} comment Comment deleted (none synchronized: nothing to do).
 * @returns {Promise<void>}
 */
async function forgetGithubComment({ githubCommentId }: { githubCommentId: string | null }): Promise<void> {
  if (!githubCommentId) return;
  await prisma.githubPendingCommentDeletion.create({ data: { githubCommentId } });
  afterCommit(() => {
    void (async () => deletePendingGithubComments(await githubToken(), [githubCommentId]))().catch((error: unknown) =>
      console.warn('Commentaire GitHub non supprimé : nouvel essai à la prochaine synchronisation.', { githubCommentId, error }),
    );
  });
}

/**
 * Deletes a comment (`deleteComment`) and, for a task's comment synchronized with GitHub, its GitHub comment: the
 * deletion in Ordo and the GitHub deletion kept pending are written together, in one transaction (both or neither).
 * @param {string} id Comment id.
 * @returns {Promise<void>}
 */
export async function deleteCommentWithGithub(id: string): Promise<void> {
  await inTransaction(async () => forgetGithubComment(await deleteComment(id)));
}
