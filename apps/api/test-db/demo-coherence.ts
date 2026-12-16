import { addDays, dayIn, DEFAULT_RECURRENCE, formatDay, parseDay, lineageOf, occurrenceDates, sharePeople, parisInstant, type Recurrence } from '@ordo/shared';
import { prisma } from '../src/db';
import { slotsOf } from '../src/services/routines/routines';
import { loadScheduleContext } from '../src/services/routines/routine-occurrences';
import { runInWorkspace } from '../src/workspace-context';
import { workspaceOf } from '../prisma/fixtures/factories';
import { routineWithChecks } from './database';

// Coherence of the demo data as the seed wrote them in the database (after `prisma db seed`): the same story as the
// checks of its data (`prisma/fixtures/coherence.ts`), read back from the rows the services wrote.

/**
 * Problems of the rows of the current workspace: references to another workspace, tasks assigned out of their project
 * or open in an archived one, time before its project began or not over, invoices of another client than their
 * project's, payments of another client's invoice, ticks out of their moments, on a parent or to come, event exceptions
 * out of their rule, lists tied to another workspace's products, stock short or dated after now, alarms at odd hours.
 * @param {string} workspaceId Workspace.
 * @returns {Promise<string[]>} Problems, empty when coherent.
 */
async function workspaceIssues(workspaceId: string): Promise<string[]> {
  const issues: string[] = [];
  const now = new Date();
  const other = { workspaceId: { not: workspaceId } };

  // --- References to another workspace -------------------------------------------------------------------------
  const crossed = {
    tâches: await prisma.task.count({ where: { OR: [{ project: other }, { assignees: { some: other } }, { parent: other }] } }),
    temps: await prisma.timeEntry.count({ where: { OR: [{ project: other }, { tasks: { some: other } }, { routines: { some: other } }] } }),
    évènements: await prisma.calendarEvent.count({ where: { OR: [{ project: other }, { contributors: { some: other } }] } }),
    routines: await prisma.routine.count({ where: { OR: [{ project: other }, { assignees: { some: other } }] } }),
    documents: await prisma.accountingDocument.count({ where: { OR: [{ project: other }, { client: other }] } }),
    mouvements: await prisma.treasuryEntry.count({ where: { OR: [{ project: other }, { client: other }] } }),
  };
  for (const [what, count] of Object.entries(crossed)) if (count) issues.push(`${count} ${what} liés à un autre espace.`);

  // --- Tasks: assignees of their project, none open in an archived project or client --------------------------
  const projects = await prisma.project.findMany({ select: { id: true, parentId: true, archivedAt: true, startDate: true, clientId: true, client: { select: { archivedAt: true } }, contributors: { select: { contributorId: true } } } });
  const byId = new Map(projects.map((project) => [project.id, project]));
  const lineage = (id: string) => lineageOf(byId, id);
  const tasks = await prisma.task.findMany({ select: { label: true, projectId: true, closedAt: true, assignees: { select: { contributor: { select: { id: true, userId: true } } } } } });
  for (const task of tasks.filter((item) => item.projectId)) {
    const tree = lineage(task.projectId!);
    const allowed = new Set(tree.flatMap((project) => project.contributors.map((link) => link.contributorId)));
    if (task.assignees.some(({ contributor }) => !contributor.userId && !allowed.has(contributor.id))) issues.push(`Tâche « ${task.label} » : assignée hors des contributeurs de son projet.`);
    if (!task.closedAt && tree.some((project) => project.archivedAt || project.client?.archivedAt)) issues.push(`Tâche « ${task.label} » : ouverte dans un projet ou un client archivé.`);
  }

  // --- Tasks: history of their statuses as they are (closed or not) -----------------------------------------
  for (const task of await prisma.task.findMany({ select: { label: true, closedAt: true, statusChanges: { orderBy: { at: 'desc' }, take: 1, select: { closed: true, at: true } } } })) {
    const last = task.statusChanges[0];
    if (last && last.closed !== Boolean(task.closedAt)) issues.push(`Tâche « ${task.label} » : historique de statuts qui ne finit pas comme elle (fermée ou non).`);
    if (last && last.at > now) issues.push(`Tâche « ${task.label} » : historique de statuts dans le futur.`);
    if (task.closedAt && task.closedAt > now) issues.push(`Tâche « ${task.label} » : fermée dans le futur.`);
  }

  // --- Time: after the start of its project, over by now, never over each other ---------------------------------
  const entries = await prisma.timeEntry.findMany({ select: { startedAt: true, endedAt: true, projectId: true }, orderBy: { startedAt: 'asc' } });
  for (const [index, entry] of entries.entries()) {
    const start = entry.projectId ? byId.get(entry.projectId)?.startDate : null;
    if (start && entry.startedAt < parisInstant(formatDay(start))) issues.push(`Temps du ${formatDay(entry.startedAt)} : avant le début de son projet.`);
    if (!entry.endedAt || entry.endedAt > now) issues.push(`Temps du ${formatDay(entry.startedAt)} : pas fini.`);
    const previous = entries[index - 1];
    if (previous?.endedAt && previous.endedAt > entry.startedAt) issues.push(`Temps du ${entry.startedAt.toISOString()} : chevauche un autre temps.`);
  }

  // --- Accounting: the client of the project, the client of the payment ----------------------------------------
  for (const document of await prisma.accountingDocument.findMany({ where: { projectId: { not: null } }, select: { label: true, clientId: true, projectId: true } })) {
    if (lineage(document.projectId!).at(-1)?.clientId !== document.clientId) issues.push(`Document « ${document.label} » : son projet n’est pas de son client.`);
  }
  for (const document of await prisma.accountingDocument.findMany({ where: { status: 'FINAL' }, select: { label: true, number: true, finalizedAt: true, sentAt: true } })) {
    if (!document.number) issues.push(`Document « ${document.label} » : validé sans numéro.`);
    if (document.sentAt && document.finalizedAt && document.sentAt < document.finalizedAt) issues.push(`Document « ${document.label} » : envoyé avant d’être validé.`);
  }
  for (const entry of await prisma.treasuryEntry.findMany({ where: { lines: { some: {} }, libraryDocuments: { some: {} } }, select: { label: true } })) {
    issues.push(`Mouvement « ${entry.label} » : décomposé, avec un justificatif hors de ses lignes.`);
  }
  for (const allocation of await prisma.treasuryAllocation.findMany({ where: { documentId: { not: null } }, select: { entry: { select: { label: true, clientId: true } }, document: { select: { clientId: true } } } })) {
    if (allocation.entry.clientId && allocation.entry.clientId !== allocation.document?.clientId) issues.push(`Mouvement « ${allocation.entry.label} » : règle la facture d’un autre client.`);
  }

  // --- Routines: ticks in their moments, never on a parent, never to come --------------------------------------
  const schedules = await loadScheduleContext();
  const parents = new Set((await prisma.routine.findMany({ where: { parentId: { not: null }, archivedAt: null }, select: { parentId: true } })).map((routine) => routine.parentId));
  for (const { id, label } of await prisma.routine.findMany({ where: { checks: { some: {} } }, select: { id: true, label: true } })) {
    if (parents.has(id)) issues.push(`Routine « ${label} » : une parente cochée.`);
    const routine = await routineWithChecks(id);
    for (const check of await prisma.routineCheck.findMany({ where: { routineId: id } })) {
      const date = formatDay(check.date);
      const moment = slotsOf(routine, date, schedules)[check.slot];
      if (check.doneAt > now) issues.push(`Routine « ${label} » : cochée dans le futur.`);
      if (!moment) {
        issues.push(`Routine « ${label} » : coche du ${date} hors de ses moments.`);
        continue;
      }
      if (!moment.fromTime || !moment.dueTime) continue;
      const from = parisInstant(date, moment.fromTime);
      const to = parisInstant(moment.dueTime > moment.fromTime ? date : addDays(date, 1), moment.dueTime);
      if (check.doneAt < from || check.doneAt > to) issues.push(`Routine « ${label} » : cochée le ${date} hors de son moment ${moment.fromTime}–${moment.dueTime}.`);
    }
  }

  // --- Time spent on a routine: the routine ticked that day, when the time ended or later -----------------------
  for (const entry of await prisma.timeEntry.findMany({ where: { routines: { some: {} } }, select: { startedAt: true, endedAt: true, routines: { select: { routine: { select: { id: true, label: true } } } } } })) {
    for (const { routine } of entry.routines) {
      const ticked = await prisma.routineCheck.count({ where: { routineId: routine.id, date: parseDay(dayIn(entry.startedAt)), doneAt: { gte: entry.endedAt ?? now } } });
      if (!ticked) issues.push(`Routine « ${routine.label} » : temps du ${dayIn(entry.startedAt)} sans coche à sa fin ou après.`);
    }
  }

  // --- Calendar: exceptions on days of their rule ----------------------------------------------------------------
  for (const event of await prisma.calendarEvent.findMany({ where: { tasks: { some: {} } }, select: { label: true, contributors: { select: { contributorId: true } }, tasks: { select: { task: { select: { label: true, assignees: { select: { contributorId: true } } } } } } } })) {
    const contributors = event.contributors.map((link) => link.contributorId);
    for (const { task } of event.tasks) {
      if (!sharePeople(task.assignees.map((link) => link.contributorId), contributors)) issues.push(`Évènement « ${event.label} » : sans contributeur en commun avec « ${task.label} ».`);
    }
  }
  for (const exception of await prisma.calendarEventException.findMany({ select: { date: true, event: { select: { label: true, startDate: true, recurrence: true } } } })) {
    if (!exception.event.recurrence) continue;
    const rule: Recurrence = { ...DEFAULT_RECURRENCE, ...(exception.event.recurrence as Partial<Recurrence>) };
    const day = formatDay(exception.date);
    if (!occurrenceDates(rule, formatDay(exception.event.startDate), day, day).includes(day)) issues.push(`Évènement « ${exception.event.label} » : exception du ${day} hors de sa règle.`);
  }

  // --- Lists and stock: of this workspace, nothing short, nothing dated after now ---------------------------------
  const listItemsCrossed = await prisma.listItem.count({ where: { product: other } });
  if (listItemsCrossed) issues.push(`${listItemsCrossed} éléments de listes liés à un produit d’un autre espace.`);
  for (const lot of await prisma.stockLot.findMany({ where: { quantity: { lt: 0 } }, select: { product: { select: { label: true } } } })) issues.push(`Stock « ${lot.product.label} » : lot négatif.`);
  if (await prisma.stockMovement.count({ where: { date: { gt: now } } })) issues.push('Mouvements de stock dans le futur.');
  if (await prisma.checklistItem.count({ where: { checkedAt: { gt: now } } })) issues.push('Éléments de checklist cochés dans le futur.');

  // --- Alarms: at an hour that makes sense ---------------------------------------------------------------------
  for (const alarm of await prisma.alarm.findMany({ where: { time: { not: null } }, select: { label: true, time: true } })) {
    if (alarm.time! < '07:00' || alarm.time! > '21:30') issues.push(`Alarme « ${alarm.label} » : sonne à ${alarm.time}.`);
  }
  return issues;
}

/**
 * Problems of the demo data in the database: those of its professional and its personal workspace.
 * @returns {Promise<string[]>} Problems, each with its workspace; empty when coherent.
 */
export async function demoIssues(): Promise<string[]> {
  const issues: string[] = [];
  for (const [kind, label] of [
    ['PRO', 'Atelier'],
    ['PERSO', 'Maison'],
  ] as const) {
    const { id } = await workspaceOf(kind, label);
    issues.push(...(await runInWorkspace({ id, kind }, () => workspaceIssues(id))).map((issue) => `${kind} : ${issue}`));
  }
  return issues;
}
