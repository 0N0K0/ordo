/**
 * Counts the SQL statements the save of one field sends to the database, on a local database: the field is saved with
 * the value it already has, in one transaction rolled back at the end (nothing written). The statements of the
 * transaction itself (BEGIN, ROLLBACK) are not counted; the read of the value it already has is (one statement).
 *
 * Usage: `npx tsx src/cli/count-field-save-queries.ts <workspaceId> <PRO|PERSO> <case> <id>`, case among
 * task-label, time-description, milestone-label, project-label, contributor-name.
 */
import pg from 'pg';
import { inTransaction, prisma } from '../db';
import type { WorkspaceKind } from '../generated/prisma/enums';
import { runInWorkspace } from '../workspace-context';
import { updateTask } from '../services/tasks/tasks';
import { updateTimeEntry } from '../services/tasks/time-entries';
import { updateMilestone } from '../services/tasks/milestones';
import { updateProject } from '../services/projects/projects';
import { updateContributor } from '../services/projects/contributors';

/** Saves of one field, each with the value the item already has. */
const CASES: Record<string, (id: string) => Promise<unknown>> = {
  'task-label': async (id) => updateTask(id, { label: (await prisma.task.findUniqueOrThrow({ where: { id } })).label }),
  'time-description': async (id) => updateTimeEntry(id, { description: (await prisma.timeEntry.findUniqueOrThrow({ where: { id } })).description }),
  'milestone-label': async (id) => updateMilestone(id, { label: (await prisma.milestone.findUniqueOrThrow({ where: { id } })).label }),
  'project-label': async (id) => updateProject(id, { label: (await prisma.project.findUniqueOrThrow({ where: { id } })).label }),
  'contributor-name': async (id) => updateContributor(id, { name: (await prisma.contributor.findUniqueOrThrow({ where: { id } })).name }),
};

/** Thrown at the end of the transaction: rolls it back. */
class RollBack extends Error {}

const [workspaceId, kind, name, id] = process.argv.slice(2);
const save = CASES[name ?? ''];
if (!workspaceId || !kind || !save || !id) {
  console.error(`Usage: <workspaceId> <PRO|PERSO> <${Object.keys(CASES).join('|')}> <id>`);
  process.exit(1);
}

let counting = false;
let count = 0;
const query = pg.Client.prototype.query as (...args: unknown[]) => unknown;
/**
 * Query of a database connection, counted while the save runs.
 * @param {unknown[]} args Arguments of the query.
 * @returns {unknown} What the query gives.
 */
pg.Client.prototype.query = function counted(this: pg.Client, ...args: unknown[]) {
  if (counting) count += 1;
  return query.apply(this, args);
} as typeof pg.Client.prototype.query;

try {
  await runInWorkspace({ id: workspaceId, kind: kind as WorkspaceKind }, () =>
    inTransaction(async () => {
      counting = true;
      await save(id);
      counting = false;
      throw new RollBack();
    }),
  );
} catch (error) {
  if (!(error instanceof RollBack)) throw error;
} finally {
  await prisma.$disconnect();
}
console.log(`${name}: ${count - 1} SQL statements (besides the read of the value it already has), nothing written.`);
