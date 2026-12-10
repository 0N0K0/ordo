import { unscopedPrisma } from '../../db';
import type { Workspace } from '../../generated/prisma/client';
import { runInWorkspace } from '../../workspace-context';
import { BY_POSITION } from '../core/ordering';

/**
 * Runs a job in every workspace, one after the other (an error in one does not stop the others).
 * @param {(workspace: Workspace) => Promise<unknown>} job Job.
 * @returns {Promise<void>}
 */
export async function forEachWorkspace(job: (workspace: Workspace) => Promise<unknown>): Promise<void> {
  const workspaces = await unscopedPrisma.workspace.findMany({ orderBy: BY_POSITION });
  for (const workspace of workspaces) {
    try {
      await runInWorkspace(workspace, () => job(workspace));
    } catch (error) {
      console.error(`Workspace « ${workspace.label} »:`, error);
    }
  }
}

/**
 * Runs a background job a while after the start, then at an interval (Node timers, no cron); a run still going when
 * the next one is due makes it skip; a failure is logged, the next run comes anyway.
 * @param {string} label What fails, in the log (« Envois programmés »).
 * @param {() => Promise<unknown>} job Job.
 * @param {{ delay: number, interval: number }} timing First run (ms after the start), interval (ms).
 * @returns {void}
 */
export function scheduleJob(label: string, job: () => Promise<unknown>, { delay, interval }: { delay: number; interval: number }): void {
  let running = false;
  const run = () => {
    if (running) return;
    running = true;
    void job()
      .catch((error: unknown) => console.warn(`${label} en échec.`, error))
      .finally(() => {
        running = false;
      });
  };
  setTimeout(run, delay);
  setInterval(run, interval);
}

/**
 * Runs a background job in every workspace a while after the start, then at an interval (`scheduleJob`).
 * @param {string} label What fails, in the log (« Envois programmés »).
 * @param {(workspace: Workspace) => Promise<unknown>} job Job, run in each workspace.
 * @param {{ delay: number, interval: number }} timing First run (ms after the start), interval (ms).
 * @returns {void}
 */
export function schedulePerWorkspace(label: string, job: (workspace: Workspace) => Promise<unknown>, timing: { delay: number; interval: number }): void {
  scheduleJob(label, () => forEachWorkspace(job), timing);
}
