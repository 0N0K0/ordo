/**
 * Imports the tasks of a table (CSV) into a project without tasks. Simulation by default: the table is read and checked
 * against the project, and the report printed, nothing written; `--apply` writes it, all or nothing.
 *
 * Usage: `npm run tasks:import -- <file.csv> <workspace> <project> [--apply]`, the workspace and the project given by
 * their id or their label.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { countOf, nameKey, type TaskAutomationReport, type TaskImportCheck, type TaskImportError } from '@ordo/shared';
import { prisma, unscopedPrisma } from '../db';
import { runInWorkspace } from '../workspace-context';
import { checkTaskImport, importTasks } from '../services/tasks/task-import';

const USAGE = 'Usage : npm run tasks:import -- <fichier.csv> <espace> <projet> [--apply] (espace et projet : identifiant ou libellé)';

/**
 * One row among those with this id or this label (same name), or the reason none is chosen.
 * @param {readonly { id: string, label: string }[]} rows Rows.
 * @param {string} wanted Id or label.
 * @param {string} what « Espace », « Projet ».
 * @returns {T} Row.
 */
function pick<T extends { id: string; label: string }>(rows: readonly T[], wanted: string, what: string): T {
  const byId = rows.find((row) => row.id === wanted);
  if (byId) return byId;
  const same = rows.filter((row) => nameKey(row.label) === nameKey(wanted));
  if (same.length === 1) return same[0];
  throw new Error(
    same.length ? `${what} « ${wanted} » : plusieurs portent ce libellé, donnez son identifiant (${same.map((row) => row.id).join(', ')}).` : `${what} « ${wanted} » introuvable.`,
  );
}

/**
 * Line of a refusal: its line of the table and ID, then the reason.
 * @param {TaskImportError} error Refusal.
 * @returns {string} Line.
 */
function errorLine(error: TaskImportError): string {
  const where = [error.line === null ? null : `ligne ${error.line}`, error.key].filter(Boolean).join(', ');
  return `  - ${where ? `${where} : ` : ''}${error.message}`;
}

/**
 * Labels of a column, those to create marked.
 * @param {string} what « Jalons », « Catégories », « Priorités ».
 * @param {readonly string[]} labels Labels of the table.
 * @param {readonly string[]} created Those without a value yet.
 * @returns {string} Line.
 */
function labelsLine(what: string, labels: readonly string[], created: readonly string[]): string {
  const marked = labels.map((label) => (created.includes(label) ? `« ${label} » (à créer)` : `« ${label} »`));
  return `${what} : ${labels.length} dont ${created.length} à créer${marked.length ? ` — ${marked.join(', ')}` : ''}`;
}

/**
 * Line of a rule of the workspace applied after the import: what it did, to how many tasks, or why it could not.
 * @param {TaskAutomationReport} rule Rule applied.
 * @returns {string} Line.
 */
function automationLine(rule: TaskAutomationReport): string {
  return `  - « ${rule.label} » : ${rule.error ?? `${rule.changes.join(', ')} (${countOf(rule.taskIds.length, 'tâche')})`}`;
}

/**
 * Report of an import, simulated, refused or written.
 * @param {TaskImportCheck} check Check of the table.
 * @param {boolean} apply Whether the import was asked (`--apply`).
 * @param {readonly TaskAutomationReport[]} automations Rules of the workspace applied after it.
 * @returns {string} Report.
 */
function report(check: TaskImportCheck, apply: boolean, automations: readonly TaskAutomationReport[]): string {
  const { table, created } = check;
  const subtasks = table.tasks.filter((task) => task.parentKey !== null).length;
  let title = `Simulation pour le projet « ${check.project.label} » : rien n’est écrit (--apply pour importer).`;
  if (apply) title = check.errors.length ? `Import refusé : rien n’est écrit (projet « ${check.project.label} »).` : `Import écrit dans le projet « ${check.project.label} ».`;
  return [
    title,
    `Tâches : ${table.tasks.length} (${table.tasks.length - subtasks} du premier niveau, ${countOf(subtasks, 'sous-tâche')} ; ${countOf(check.ownValues, 'sous-tâche')} avec une priorité ou un jalon autres que ceux de sa parente)`,
    labelsLine('Jalons', table.milestones, created.milestones),
    labelsLine('Catégories', table.categories, created.categories),
    labelsLine('Priorités', table.priorities, created.priorities),
    `Liens « bloque » : ${table.blocks.length} ; liens « relative à » : ${table.relations.length}`,
    `IDs du tableau remplacés par un numéro de tâche dans les descriptions : ${table.references}`,
    ...(automations.length ? [`Règles d’automatisation appliquées après l’import : ${automations.length}`, ...automations.map(automationLine)] : []),
    ...(check.errors.length ? [`Refusé, rien n’est écrit : ${countOf(check.errors.length, 'erreur')}`, ...check.errors.map(errorLine)] : []),
  ].join('\n');
}

const args = process.argv.slice(2);
const apply = args.includes('--apply');
const [file, workspaceWanted, projectWanted] = args.filter((arg) => arg !== '--apply');
if (!file || !workspaceWanted || !projectWanted) {
  console.error(USAGE);
  process.exit(1);
}

try {
  // A relative path is read from where npm was run (npm runs the script in apps/api).
  const text = readFileSync(resolve(process.env.INIT_CWD ?? process.cwd(), file), 'utf8');
  const workspace = pick(await unscopedPrisma.workspace.findMany({ select: { id: true, label: true, kind: true } }), workspaceWanted, 'Espace');
  const result = await runInWorkspace(workspace, async () => {
    const project = pick(await prisma.project.findMany({ select: { id: true, label: true } }), projectWanted, 'Projet');
    return apply ? importTasks(text, project.id, [], { emptyProject: true }) : { ...(await checkTaskImport(text, project.id, [], { emptyProject: true })), automations: [] };
  });
  console.log(report(result, apply, result.automations));
  process.exitCode = result.errors.length ? 1 : 0;
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
