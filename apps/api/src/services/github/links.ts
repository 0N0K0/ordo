import { afterCommit, prisma } from '../../db';
import type { GithubProjectLink } from '../../generated/prisma/client';
import { deleteItem, updateContent } from './board';
import { githubToken } from './client';
import { goneIssueCloseReason, lineageOf, mapById, type TaskCloseReason } from '@ordo/shared';
import { clientError } from '../../graphql/errors';

/**
 * Board link of a project: its own, or the one of its closest linked ancestor.
 * @param {string} projectId Project.
 * @returns {Promise<GithubProjectLink | null>} Link.
 */
async function linkOfProject(projectId: string): Promise<GithubProjectLink | null> {
  for (let current: string | null = projectId; current;) {
    const link = await prisma.githubProjectLink.findUnique({ where: { projectId: current } });
    if (link) return link;
    current = (await prisma.project.findUnique({ where: { id: current }, select: { parentId: true } }))?.parentId ?? null;
  }
  return null;
}

/**
 * Board link of every project of a linked tree (its own, or the one of its closest linked ancestor), read at once.
 * @returns {Promise<Map<string, GithubProjectLink>>} Link, by project (none outside a linked tree).
 */
export async function linksByProject(): Promise<Map<string, GithubProjectLink>> {
  const [projects, links] = await Promise.all([prisma.project.findMany({ select: { id: true, parentId: true } }), prisma.githubProjectLink.findMany()]);
  const byProject = new Map(links.map((link) => [link.projectId, link]));
  const byId = mapById(projects);
  const result = new Map<string, GithubProjectLink>();
  for (const project of projects) {
    const link = lineageOf(byId, project.id).find((ancestor) => byProject.has(ancestor.id));
    if (link) result.set(project.id, byProject.get(link.id)!);
  }
  return result;
}

/**
 * An item of a board to remove, with the task that had it, its issue (none: a draft issue) and how that issue is closed
 * once its task is gone (`goneIssueCloseReason`; null: left as it is).
 */
interface LeavingItem {
  id: string;
  itemId: string;
  link: GithubProjectLink | null;
  issueId: string | null;
  closeReason: TaskCloseReason | null;
}

/**
 * Items of the given tasks, each with its board (found now: the project, and its link, may be deleted right after).
 * @param {string[]} ids Task ids.
 * @returns {Promise<LeavingItem[]>} Items.
 */
async function itemsOf(ids: string[]): Promise<LeavingItem[]> {
  const tasks = await prisma.task.findMany({
    where: { id: { in: ids }, githubItemId: { not: null } },
    select: { id: true, githubItemId: true, projectId: true, githubContentId: true, githubContentType: true, githubSnapshot: true, closedAt: true, closeReason: true },
  });
  return Promise.all(
    tasks.map(async (task) => ({
      id: task.id,
      itemId: task.githubItemId!,
      link: task.projectId ? await linkOfProject(task.projectId) : null,
      issueId: task.githubContentType === 'ISSUE' ? task.githubContentId : null,
      closeReason: goneIssueCloseReason({ closedAt: task.closedAt, closeReason: task.closeReason, snapshot: task.githubSnapshot }),
    })),
  );
}

/**
 * Removes items from their boards in the background (a draft issue is deleted, an issue stays in its repository,
 * closed when asked and its link is enabled: `goneIssueCloseReason`), once the current work is committed
 * (`afterCommit`); a GitHub failure is only logged, item by item.
 * @param {LeavingItem[]} items Items.
 * @param {boolean} unlessRelinked An item a task holds again by then (its issue added to the board again by a sync, the
 * board then giving the same item) is kept.
 * @param {boolean} [closeIssues] Their issues are closed (their tasks are gone), unless their link is disabled. Optional. Default = false.
 * @returns {void}
 */
function removeItems(items: LeavingItem[], unlessRelinked: boolean, closeIssues = false): void {
  const removed = items.filter((item) => item.link);
  if (removed.length === 0) return;
  afterCommit(() => {
    void (async () => {
      const token = await githubToken();
      for (const { itemId, link, issueId, closeReason } of removed) {
        // Read just before the removal: a sync relinking the item between this read and the removal (a few
        // milliseconds) still loses it, and archives its task at the next sync.
        if (unlessRelinked && (await prisma.task.findUnique({ where: { githubItemId: itemId }, select: { id: true } }))) continue;
        // One failure does not keep the others on their boards.
        await deleteItem(token, link!.githubProjectId, itemId).catch((error: unknown) => console.warn('Item GitHub non retiré.', { itemId, error }));
        if (closeIssues && issueId && closeReason && link!.enabled) {
          await updateContent(token, 'ISSUE', issueId, { closed: closeReason }).catch((error: unknown) => console.warn('Issue GitHub non fermée.', { issueId, error }));
        }
      }
    })().catch((error: unknown) => console.warn('Items GitHub non retirés.', error));
  });
}

/**
 * Removes from their GitHub boards the items of tasks about to be deleted (or turned into routines): a draft issue is
 * deleted, an issue stays in its repository, closed (as not planned; as its task when closed; left alone when already
 * closed, or when its link is disabled). Done in the background: a GitHub failure does not
 * block the deletion. Inside a transaction, started only once it is committed (a rollback keeps the tasks, their items
 * and their issues as they were).
 * @param {string[]} ids Task ids.
 * @returns {Promise<void>}
 */
export async function forgetGithubItems(ids: string[]): Promise<void> {
  removeItems(await itemsOf(ids), false, true);
}

/**
 * Items of tasks about to move to a project that leave their board (out of any project, or to a tree with another
 * board or none; a task without board found keeps no item either); those staying in the same tree keep theirs.
 * @param {string[]} ids Task ids.
 * @param {string | null} projectId Project the tasks move to (null: out of any project).
 * @returns {Promise<{ ids: string[], remove: () => void }>} Tasks whose item goes (their `githubItemId` to clear with
 * the move), and the removal of their items from the boards, to call once the move is written (it waits for the commit
 * of the current transaction, and keeps an item a task holds again by then).
 */
export async function githubItemsLeaving(ids: string[], projectId: string | null): Promise<{ ids: string[]; remove: () => void }> {
  const target = projectId ? await linkOfProject(projectId) : null;
  const leaving = (await itemsOf(ids)).filter((item) => !item.link || item.link.id !== target?.id);
  return { ids: leaving.map((item) => item.id), remove: () => removeItems(leaving, true) };
}


/** Message of the error refusing a draft task in a project tree linked to a GitHub board. */
export const GITHUB_DRAFT_MESSAGE = 'Tâche d’un projet lié à GitHub : elle ne peut pas être un brouillon.';

/**
 * Refuses drafts of tasks of a project tree linked to a GitHub board (BAD_USER_INPUT `GITHUB_DRAFT_MESSAGE`): the
 * board mirrors every task of its tree, and has no draft of Ordo.
 * @param {readonly (string | null)[]} projectIds Projects of the tasks made drafts (null: a task of none).
 * @returns {Promise<void>}
 */
export async function refuseGithubDrafts(projectIds: readonly (string | null)[]): Promise<void> {
  const linked = projectIds.filter((id): id is string => id !== null);
  if (!linked.length) return;
  const links = await linksByProject();
  if (linked.some((id) => links.has(id))) throw clientError('BAD_USER_INPUT', GITHUB_DRAFT_MESSAGE);
}

/**
 * Refuses a project tree with draft tasks about to be linked to a GitHub board, or moved into a linked tree (BAD_USER_INPUT
 * `GITHUB_DRAFT_MESSAGE`): the board would mirror its drafts.
 * @param {readonly string[]} projectIds Projects of the tree.
 * @returns {Promise<void>}
 */
export async function refuseDraftTasksIn(projectIds: readonly string[]): Promise<void> {
  if (projectIds.length && (await prisma.task.count({ where: { projectId: { in: [...projectIds] }, draft: true } }))) throw clientError('BAD_USER_INPUT', GITHUB_DRAFT_MESSAGE);
}

/**
 * Refuses a project moved under a parent in a tree linked to a GitHub board while it, or one of its sub-projects, has
 * draft tasks (`refuseDraftTasksIn`).
 * @param {string | null} parentId New parent (none: nothing checked).
 * @param {readonly string[]} projectIds The project moved and its sub-projects.
 * @returns {Promise<void>}
 */
export async function refuseDraftsMovedUnderGithub(parentId: string | null, projectIds: readonly string[]): Promise<void> {
  if (parentId && (await linksByProject()).has(parentId)) await refuseDraftTasksIn(projectIds);
}
