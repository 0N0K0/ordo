import { beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '../src/db';
import { bulkDeleteTasks } from '../src/services/tasks/tasks';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { taskFactory, workspaceOf } from '../prisma/fixtures/factories';
import { deleteCommentWithGithub, pendingGithubCommentDeletions } from '../src/services/github/comment-deletions';
import { freshWorkspace } from './database';

// A task's comment synchronized with GitHub, deleted in Ordo: its GitHub deletion is kept pending in the same
// transaction as its deletion (both or neither), and outlives its task (`docs/business-rules/cross-cutting/github.md`).

// GitHub is never called: the try after the commit finds no connection, and the deletion stays pending.
vi.mock('../src/services/github/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/services/github/client')>()),
  githubToken: () => Promise.reject(new Error('Connectez d’abord GitHub (Paramètres › GitHub).')),
}));

let workspace: WorkspaceScope;
let taskId: string;
let commentId: string;

/**
 * Runs a function in the workspace of the test.
 * @param {() => Promise<T>} fn Function.
 * @returns {Promise<T>} Its result.
 */
const inWorkspace = <T>(fn: () => Promise<T>): Promise<T> => runInWorkspace(workspace, fn);

/**
 * GitHub comments whose deletion is pending in the workspace.
 * @returns {Promise<string[]>} Their ids.
 */
const pending = async () => (await inWorkspace(() => prisma.githubPendingCommentDeletion.findMany({ select: { githubCommentId: true } }))).map((row) => row.githubCommentId);

beforeEach(async () => {
  workspace = await freshWorkspace();
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  const githubCommentId = `gh-comment-${Date.now()}`;
  ({ taskId, commentId } = await inWorkspace(async () => {
    const task = await taskFactory.create({ label: 'Synchronisée' });
    const comment = await prisma.comment.create({ data: { taskId: task.id, body: 'Texte', githubCommentId, githubBody: 'Texte', githubAuthor: 'moi' } });
    return { taskId: task.id, commentId: comment.id };
  }));
});

describe('suppression sur GitHub d’un commentaire supprimé dans Ordo', () => {
  it('writes the pending GitHub deletion with the deletion of the comment', async () => {
    const { githubCommentId } = await inWorkspace(() => prisma.comment.findUniqueOrThrow({ where: { id: commentId } }));
    await inWorkspace(() => deleteCommentWithGithub(commentId));
    expect(await inWorkspace(() => prisma.comment.count({ where: { id: commentId } }))).toBe(0);
    expect(await pending()).toEqual([githubCommentId]);
  });

  it('keeps the comment when its pending deletion cannot be written (rolled back together)', async () => {
    const { githubCommentId } = await inWorkspace(() => prisma.comment.findUniqueOrThrow({ where: { id: commentId } }));
    // A row for the same GitHub comment already: the unique constraint refuses the second.
    await inWorkspace(() => prisma.githubPendingCommentDeletion.create({ data: { githubCommentId: githubCommentId! } }));
    await expect(inWorkspace(() => deleteCommentWithGithub(commentId))).rejects.toThrow();
    expect(await inWorkspace(() => prisma.comment.count({ where: { id: commentId } }))).toBe(1);
    expect(await pending()).toEqual([githubCommentId]);
  });

  it('keeps the pending deletion once its task is deleted', async () => {
    const { githubCommentId } = await inWorkspace(() => prisma.comment.findUniqueOrThrow({ where: { id: commentId } }));
    await inWorkspace(() => deleteCommentWithGithub(commentId));
    await inWorkspace(() => bulkDeleteTasks([taskId], true));
    expect(await inWorkspace(() => prisma.task.count({ where: { id: taskId } }))).toBe(0);
    expect(await pending()).toEqual([githubCommentId]);
  });

  it('keeps the pending deletions of each workspace apart: the same GitHub comment in two, each seeing its own', async () => {
    const { githubCommentId } = await inWorkspace(() => prisma.comment.findUniqueOrThrow({ where: { id: commentId } }));
    const { id: otherId, kind } = await workspaceOf('PERSO', 'Maison');
    const other = { id: otherId, kind };
    try {
      await runInWorkspace(other, () => prisma.githubPendingCommentDeletion.create({ data: { githubCommentId: githubCommentId! } }));
      expect(await inWorkspace(() => pendingGithubCommentDeletions([githubCommentId!]))).toEqual(new Set());
      await inWorkspace(() => deleteCommentWithGithub(commentId));
      expect(await pending()).toEqual([githubCommentId]);
      expect(await runInWorkspace(other, () => pendingGithubCommentDeletions([githubCommentId!]))).toEqual(new Set([githubCommentId]));
    } finally {
      await runInWorkspace(other, () => prisma.githubPendingCommentDeletion.deleteMany({ where: { githubCommentId: githubCommentId! } }));
    }
  });

  it('refuses a negative count of attempts (database check)', async () => {
    await expect(inWorkspace(() => prisma.githubPendingCommentDeletion.create({ data: { githubCommentId: 'gh-negative', attempts: -1 } }))).rejects.toThrow();
  });
});
