import { confirm } from '@inquirer/prompts';
import { prisma } from '../src/db';
import { enterWorkspace } from '../src/workspace-context';
import { env } from '../src/env';
import { parisToday } from '../src/today';
import { subscribe } from '../src/services/calendar/calendars';
import { subscribeScheduleKind } from '../src/services/calendar/work-schedules';
import { firstAccount, workspaceOf } from './fixtures/factories';
import { demoScenario, scenarioIssues } from './fixtures/coherence';
import { assertLocalDatabase } from './fixtures/local-database';
import { idOf } from './fixtures/load-workspace';
import { loadPerso } from './fixtures/load-perso';
import { loadPro } from './fixtures/load-pro';
import { purgeWorkspace } from './fixtures/purge';

// Demo data for development and staging (never production; on staging, loaded by scripts/deploy.sh when a merge on
// main changes them): one story (`fixtures/scenario.ts`, told in docs/demo-data.md), dated from today, loaded through the
// services of the API into the first professional and the first personal workspace (created when missing), after
// purging them (every business row). The account of the app (its row: username, email, password, settings), its
// « Moi » contributors, the mail accounts and the other workspaces are kept; the demo mailbox on GreenMail is
// recreated. `npm run db:seed -- --force` skips the confirmation.

// Staging runs with NODE_ENV=production too: only scripts/deploy.sh, on the main branch, lets the fixtures load there.
if (process.env.NODE_ENV === 'production' && process.env.ALLOW_FIXTURES !== 'staging') {
  console.error('Les fixtures ne se chargent pas en production.');
  process.exit(1);
}
// The database of this machine only; the staging's is filled by scripts/deploy.sh alone (`ALLOW_FIXTURES=staging`).
if (process.env.ALLOW_FIXTURES !== 'staging') {
  try {
    assertLocalDatabase(env.DATABASE_URL, 'Fixtures');
  } catch (error) {
    console.error((error as Error).message);
    process.exit(1);
  }
}

const force = process.argv.includes('--force');
if (!force && process.stdin.isTTY) {
  const ok = await confirm({
    message:
      'Le premier espace professionnel et le premier espace personnel (créés s’ils manquent) vont être vidés de toutes leurs données (clients, projets, tâches, temps, alarmes, agenda, créneaux, documents comptables, trésorerie, bibliothèque, achats, routines…) puis remplis des données de démo ; la boîte mail de démo est recréée. Le compte, les boîtes mail et les autres espaces sont conservés. Continuer ?',
    default: false,
  });
  if (!ok) process.exit(0);
}

const today = parisToday();
const now = new Date();
const { pro, perso } = demoScenario(today);
// The story holds together before anything is written.
const issues = [...scenarioIssues(pro, today, now), ...scenarioIssues(perso, today, now)];
if (issues.length) {
  console.error(`Données de démo incohérentes, rien n’est chargé :\n- ${issues.join('\n- ')}`);
  process.exit(1);
}

const workspace = await workspaceOf('PRO', 'Atelier');
const personalWorkspace = await workspaceOf('PERSO', 'Maison');
const user = await firstAccount();
if (!user) console.warn('Aucun compte : créez-le avec `npm run user:create` pour avoir des tâches assignées à « Moi ».');

/**
 * Counts of what a workspace holds, for the report of the seed.
 * @returns {Promise<Record<string, number>>} Counts by kind.
 */
const counts = async (): Promise<Record<string, number>> => ({
  clients: await prisma.client.count(),
  projets: await prisma.project.count(),
  contributeurs: await prisma.contributor.count(),
  jalons: await prisma.milestone.count(),
  sprints: await prisma.sprint.count(),
  tâches: await prisma.task.count(),
  commentaires: await prisma.taskComment.count(),
  temps: await prisma.timeEntry.count(),
  évènements: await prisma.calendarEvent.count(),
  créneaux: await prisma.workSchedule.count(),
  routines: await prisma.routine.count(),
  coches: await prisma.routineCheck.count(),
  alarmes: await prisma.alarm.count(),
  'documents comptables': await prisma.accountingDocument.count({ where: { status: { not: 'TEMPLATE' } } }),
  'documents importés': await prisma.importedDocument.count(),
  mouvements: await prisma.treasuryEntry.count(),
  budgets: await prisma.treasuryBudget.count(),
  'listes d’achats': await prisma.shoppingList.count(),
  produits: await prisma.shoppingProduct.count(),
  'documents de la bibliothèque': await prisma.libraryDocument.count(),
  graphiques: await prisma.dashboardChart.count(),
  'mails liés aux projets': await prisma.mailMessage.count(),
});

// --- Professional workspace: the agency ---------------------------------------------------------------------
enterWorkspace(workspace);
await purgeWorkspace();
const proRefs = await loadPro(pro, { workspaceId: workspace.id, user, today, now });
console.log(`Espace professionnel « ${workspace.label} » :`, await counts());

// --- Personal workspace: the household (the agency's calendar and working hours subscribed to) --------------------
enterWorkspace(personalWorkspace);
await purgeWorkspace();
const household = await loadPerso(perso, {
  workspaceId: personalWorkspace.id,
  proWorkspaceId: workspace.id,
  proCalendarId: idOf(proRefs.calendars, 'work', 'calendrier'),
  user,
  today,
  now,
});
console.log(`Espace personnel « ${personalWorkspace.label} » :`, await counts());

// --- The agency subscribes to the family calendar and to the childcare schedules ----------------------------------
enterWorkspace(workspace);
await subscribeScheduleKind(personalWorkspace.id, household.childcareTypeId);
await subscribe(household.familyCalendarId);
await prisma.$disconnect();
