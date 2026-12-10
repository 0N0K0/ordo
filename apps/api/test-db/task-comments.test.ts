import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it } from 'vitest';
import { prisma, unscopedPrisma } from '../src/db';
import { addComment, deleteComment } from '../src/services/core/comments';
import { convertRoutineToTask, convertTaskToRoutine } from '../src/services/routines/conversion';
import { bulkDeleteTasks } from '../src/services/tasks/tasks';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { parisAt, routineFactory, taskFactory } from '../prisma/fixtures/factories';
import { freezeAt, freshWorkspace } from './database';

// The comments of a task are comments as those of every other item (`docs/business-rules/cross-cutting/comments.md`):
// copied there from their former table with their GitHub link, deleted with their task, moved with their ids when a
// task becomes a routine and back, the GitHub link held by a task's comment only.

let workspace: WorkspaceScope;

beforeEach(async () => {
  freezeAt(parisAt('2026-11-02', 9));
  workspace = await freshWorkspace();
});

/**
 * Runs a piece of work in the workspace of the test.
 * @param {() => Promise<T>} work Work.
 * @returns {Promise<T>} Result.
 */
const run = <T>(work: () => Promise<T>) => runInWorkspace(workspace, work);

/** The migration that brought the comments of the tasks into the common table, as the database runs it. */
const MIGRATION = readFileSync(fileURLToPath(new URL('../prisma/migrations/20261210100000_task_comments_into_comments/migration.sql', import.meta.url)), 'utf8');

/** Its copy of the rows of the former table (read from the migration file, never copied here). */
const COPY = MIGRATION.match(/INSERT INTO "Comment"[\s\S]*?FROM "TaskComment";/)?.[0] ?? '';

/** Thrown to roll the transaction back once the copy is read. */
class RolledBack extends Error {}

describe('copie des commentaires de tâche', () => {
  it('keeps the id, task, text, dates, GitHub link and workspace of each comment', async () => {
    const task = await run(() => taskFactory.create());
    const createdAt = new Date('2026-10-01T08:00:00Z');
    const updatedAt = new Date('2026-10-02T08:00:00Z');
    let copied: unknown[] = [];
    expect(COPY).not.toBe('');
    // The copied rows have only a task as target: the former one-target check must be gone before the copy.
    expect(MIGRATION.indexOf('DROP CONSTRAINT "Comment_one_target_check"')).toBeLessThan(MIGRATION.indexOf(COPY));
    expect(MIGRATION.indexOf('ADD CONSTRAINT "Comment_one_target_check"')).toBeGreaterThan(MIGRATION.indexOf(COPY));
    await unscopedPrisma
      .$transaction(async (tx) => {
        // The former table, as a temporary one (searched first): the copy is run on it, then rolled back.
        await tx.$executeRawUnsafe(
          'CREATE TEMP TABLE "TaskComment" ("id" TEXT, "taskId" TEXT, "body" TEXT, "createdAt" TIMESTAMP(3), "updatedAt" TIMESTAMP(3), "githubCommentId" TEXT, "githubBody" TEXT, "githubAuthor" TEXT, "workspaceId" TEXT) ON COMMIT DROP',
        );
        await tx.$executeRawUnsafe(
          // Dates given as text, read without time zone (as the columns): never shifted by the zone of the session.
          'INSERT INTO "TaskComment" VALUES ($1, $2, $3, $4::timestamp, $5::timestamp, $6, $7, $8, $9), ($10, $2, $11, $4::timestamp, $4::timestamp, NULL, NULL, NULL, $9)',
          'synced',
          task.id,
          'Synchronisé',
          '2026-10-01 08:00:00',
          '2026-10-02 08:00:00',
          'IC_1',
          'Synchronisé',
          'someone',
          workspace.id,
          'local',
          'Écrit dans Ordo',
        );
        await tx.$executeRawUnsafe(COPY);
        copied = await tx.$queryRawUnsafe(
          'SELECT "id", "taskId", "body", "createdAt", "updatedAt", "githubCommentId", "githubBody", "githubAuthor", "workspaceId" FROM "Comment" WHERE "taskId" = $1 ORDER BY "id"',
          task.id,
        );
        throw new RolledBack();
      })
      .catch((error: unknown) => {
        if (!(error instanceof RolledBack)) throw error;
      });
    expect(copied).toEqual([
      { id: 'local', taskId: task.id, body: 'Écrit dans Ordo', createdAt, updatedAt: createdAt, githubCommentId: null, githubBody: null, githubAuthor: null, workspaceId: workspace.id },
      { id: 'synced', taskId: task.id, body: 'Synchronisé', createdAt, updatedAt, githubCommentId: 'IC_1', githubBody: 'Synchronisé', githubAuthor: 'someone', workspaceId: workspace.id },
    ]);
  });
});

describe('commentaires d’une tâche', () => {
  it('are written, then deleted with their task', async () => {
    await run(async () => {
      const task = await taskFactory.create();
      await addComment('TASK', task.id, 'Premier');
      await addComment('TASK', task.id, 'Second');
      expect(await prisma.comment.count({ where: { taskId: task.id } })).toBe(2);
      await bulkDeleteTasks([task.id], false);
      expect(await prisma.comment.count({ where: { taskId: task.id } })).toBe(0);
    });
  });

  it('gives back the GitHub comment of a comment deleted (deleted there by its caller)', async () => {
    await run(async () => {
      const task = await taskFactory.create();
      const comment = await addComment('TASK', task.id, 'Synchronisé');
      await prisma.comment.update({ where: { id: comment.id }, data: { githubCommentId: 'IC_2', githubBody: 'Synchronisé' } });
      await expect(deleteComment(comment.id)).resolves.toMatchObject({ githubCommentId: 'IC_2' });
    });
  });

  it('a task made a routine keeps its comments, on the first occurrence, without their GitHub link', async () => {
    await run(async () => {
      const task = await taskFactory.create({ deadline: '2026-11-05' });
      const comment = await addComment('TASK', task.id, 'À garder');
      await prisma.comment.update({ where: { id: comment.id }, data: { githubCommentId: 'IC_3', githubBody: 'À garder', githubAuthor: 'someone' } });
      const routineId = await convertTaskToRoutine(task.id, true);
      const moved = await prisma.comment.findUniqueOrThrow({ where: { id: comment.id } });
      expect(moved).toMatchObject({ taskId: null, routineId, body: 'À garder', githubCommentId: null, githubBody: null, githubAuthor: null });
      expect(moved.occurrenceDate).not.toBeNull();
    });
  });

  it('a routine made a task gives it the comments of its current occurrence, with their ids', async () => {
    await run(async () => {
      const routine = await routineFactory.create();
      const day = '2026-11-02';
      const kept = await addComment('ROUTINE', routine.id, 'Celle du jour', day);
      const taskId = await convertRoutineToTask(routine.id, true);
      expect(await prisma.comment.findUniqueOrThrow({ where: { id: kept.id } })).toMatchObject({ taskId, routineId: null, occurrenceDate: null, body: 'Celle du jour' });
    });
  });
});
