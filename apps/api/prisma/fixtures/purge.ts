import { prisma } from '../../src/db';
import type { Prisma } from '../../src/generated/prisma/client';
import { modelDelegate } from '../../src/services/core/delegate';
import { currentWorkspaceId } from '../../src/workspace-context';

/**
 * Empties the current workspace before its fixtures: every business row goes (task rules, saved and running timers,
 * lists and checklists, stock, products, shopping units, comments of mails included), with the rings of its alarms and reminders (`AlarmRing`: a
 * ring still repeating would ring again for an item gone); the account, the "Moi"
 * contributors (and their icons), the mail accounts (their credentials), the company profile and the tracking statuses
 * stay.
 * @returns {Promise<void>}
 */
export async function purgeWorkspace(): Promise<void> {
  // Rows other rows forbid to delete go first. The rings of the workspace are rows of its user (they only go with the
  // workspace deleted, which stays here): taken by their workspace.
  await prisma.alarmRing.deleteMany({ where: { workspaceId: currentWorkspaceId() } });
  // The running timers are rows of the user too, taken by the workspace of their item.
  await prisma.countdown.deleteMany({ where: { workspaceId: currentWorkspaceId() } });
  await prisma.alarm.deleteMany();
  await prisma.treasuryAllocation.deleteMany();
  await prisma.treasuryEntry.deleteMany();
  await prisma.accountingDocument.updateMany({ data: { sourceId: null } });
  await prisma.accountingDocument.deleteMany();
  const emptied: Uncapitalize<Prisma.ModelName>[] = [
    'taskAutomation',
    'savedCountdown',
    'checklist',
    'list',
    'stockMovement',
    'stockLot',
    'stockLocation',
    'shoppingUnit',
    // The comments of the mails: no row of the workspace holds them.
    'comment',
    // A comment deleted in the workspace and not yet on GitHub: never deleted there afterwards.
    'githubPendingCommentDeletion',
    'scheduledMail',
    'mailMark',
    'mailSearch',
    'mailLabel',
    'routine',
    // Before the lists: those without list go only by themselves (those of a list go with it).
    'shoppingOrder',
    'shoppingList',
    'shoppingProduct',
    'shoppingStore',
    'shoppingStorage',
    'place',
    'libraryDocument',
    'documentFolder',
    'importedDocument',
    'documentSequence',
    'catalogItem',
    'treasuryBudget',
    'treasuryRelation',
    'treasuryContext',
    // Before their accounts and payment methods (they hold them).
    'treasuryCard',
    'treasuryAccount',
    'treasuryPaymentMethod',
    'treasuryCounterparty',
    'calendarEvent',
    'calendarSubscription',
    'calendar',
    'workScheduleSubscription',
    'workSchedule',
    'scheduleType',
    'timeEntry',
    'task',
    'taskView',
    'dashboard',
    'project',
    'client',
    'projectStatus',
    'taskStatus',
    'taskPriority',
    'taskType',
    'category',
    'attachment',
  ];
  for (const model of emptied) await modelDelegate<{ deleteMany: () => Promise<unknown> }>(model).deleteMany();
  await prisma.contributor.deleteMany({ where: { userId: null } });
  await prisma.contributor.updateMany({ data: { teamMember: false } });
  await prisma.icon.deleteMany({ where: { contributors: { none: {} } } });
}
