import {
  addDays,
  daysBetween,
  formatDay,
  formatOptionalDay,
  notTakingPlaceDays,
  placedOccurrences,
  parseDay,
  type PlacedOccurrence,
  parseOptionalDay,
  exceptionOn,
  ruleExceptions,
  type Recurrence,
  type RuleException,
  recurringInvoiceChangesSchema,
  recurringInvoiceSchema as settingsSchema,
  storedExceptions,
  storedRepetition,
  withExceptions,
  ISSUE_DUE_FIRST,
} from '@ordo/shared';
import { repetitionData } from '../core/repetition';
import { z } from 'zod';
import { copiedCollectionAccount } from '../treasury/treasury-account-roles';
import { prisma } from '../../db';
import { parisToday } from '../../today';
import type { RecurringInvoice } from '../../generated/prisma/client';
import { clientError, parseInput } from '../../graphql/errors';
import { createDocument, editableFields, findDocument, latestIssueDate, withoutDeductions } from './accounting-documents';
import { requirePro } from '../workspaces/current-workspace';
import { findActive, refuseArchived } from '../core/archive';
import { findOrNotFound } from '../core/lookup';

export type RecurringSettings = z.input<typeof settingsSchema>;
export type RecurringChanges = z.input<typeof recurringInvoiceChangesSchema>;

/**
 * Invoices of a schedule issued within some days (both included), by their issue date: its occurrences that take place
 * (one « annulée » issues nothing), each on its own day or on the day its exception « modifiée » gives (`startDate`),
 * those of days of its rule elsewhere moved there included. In the order of their issue dates.
 * @param {Recurrence} rule Rule, with its exceptions.
 * @param {string} start First date of the schedule.
 * @param {string} from First day.
 * @param {string} to Last day, included.
 * @returns {PlacedOccurrence[]} Occurrences: the day of the rule (`date`) and the issue date (`day`).
 */
export function issuedOccurrences(rule: Recurrence, start: string, from: string, to: string): PlacedOccurrence[] {
  const cancelled = notTakingPlaceDays(rule);
  return placedOccurrences(rule, start, from, to).filter((occurrence) => !cancelled.has(occurrence.date));
}

/**
 * Payments expected from a schedule up to a day: its invoices issued from a day on (`issuedOccurrences`), each paid after
 * the same delay as its model (due date − issue date of the model), those paid after that day left out.
 * @param {Recurrence} rule Rule, with its exceptions.
 * @param {string} start First date of the schedule.
 * @param {string} from First issue date (its next one).
 * @param {string} until Last day, included.
 * @param {number} delay Days between the issue and the payment.
 * @returns {{ date: string, paidOn: string }[]} Day of the rule of each occurrence and its payment day.
 */
export function recurringPayments(rule: Recurrence, start: string, from: string, until: string, delay: number): { date: string; paidOn: string }[] {
  return issuedOccurrences(rule, start, from, until)
    .map((occurrence) => ({ date: occurrence.date, paidOn: addDays(occurrence.day, delay) }))
    .filter((payment) => payment.paidOn <= until);
}

/**
 * First issue date of a schedule on or after a date (`issuedOccurrences`).
 * @param {Recurrence} rule Rule, with its exceptions.
 * @param {string} start First date of the schedule.
 * @param {string} from Date.
 * @returns {string | null} Date, null when the schedule is over.
 */
export function nextIssueDate(rule: Recurrence, start: string, from: string): string | null {
  const first = from < start ? start : from;
  // Looks a little over two years ahead (yearly schedules included).
  return issuedOccurrences(rule, start, first, addDays(first, 800))[0]?.day ?? null;
}

/**
 * A schedule as stored, before a change: its rule with its exceptions, its first date, its next issue date (the first
 * day whose invoices are not issued yet: those of the days before it are issued, or let go).
 */
export interface IssuedSchedule {
  rule: Recurrence | null;
  start: string;
  nextDate: string | null;
}

/** Refusal of an occurrence moved to a day before the first one of its schedule, or before today. */
export const MOVED_ISSUE_TOO_EARLY = 'Une facture déplacée est émise à partir d’aujourd’hui, et pas avant la première facture.';

/** Refusal of an occurrence moved, or moved again, once its invoice is issued. */
export const MOVED_ISSUE_DONE = 'Cette facture est déjà émise : elle ne se déplace plus.';

/**
 * Whether the invoice of an occurrence of a schedule (a day of its rule) is issued already: it takes place and its issue
 * date is before the first day not issued yet (its next issue date, today at the latest).
 * @param {IssuedSchedule} schedule Schedule as stored.
 * @param {string} today Today.
 * @param {string} date Day of the rule.
 * @returns {boolean} Issued.
 */
export function wasIssued({ rule, start, nextDate }: IssuedSchedule, today: string, date: string): boolean {
  if (!rule || date < start) return false;
  const tomorrow = addDays(today, 1);
  const bound = nextDate && nextDate < tomorrow ? nextDate : tomorrow;
  const own = exceptionOn(rule, date);
  const day = own && own.kind !== 'NONE' && own.startDate ? own.startDate : date;
  return day < bound && issuedOccurrences(rule, start, day, day).some((occurrence) => occurrence.date === date);
}

/** Refusal of an occurrence moved to a day whose invoices are issued already. */
export const MOVED_ISSUE_DAY_DONE = 'Les factures de ce jour sont déjà émises : choisissez un autre jour.';

/**
 * Whether a schedule has issued invoices on a day already (a day before its first day not issued yet).
 * @param {IssuedSchedule} schedule Schedule as stored.
 * @param {string} today Today.
 * @param {string} day Day.
 * @returns {boolean} Some issued.
 */
const issuedOn = (schedule: IssuedSchedule, today: string, day: string): boolean =>
  Boolean(schedule.rule) && issuedOccurrences(schedule.rule!, schedule.start, day, day).some((occurrence) => wasIssued(schedule, today, occurrence.date));

/**
 * Refusal of exceptions sent for a schedule, if any: an exception « modifiée » moved before its first date, or, new or
 * changed, before today (`MOVED_ISSUE_TOO_EARLY`: it would never be issued) or onto a day whose invoices are issued
 * already (`MOVED_ISSUE_DAY_DONE`: it would be lost, or issue that day again); an occurrence whose invoice is issued
 * moved, or its move changed or removed (`MOVED_ISSUE_DONE`: it would be issued twice).
 * @param {IssuedSchedule | null} schedule Schedule as stored (none: a new one).
 * @param {readonly RuleException[]} exceptions Exceptions sent.
 * @param {string} start First date of the schedule, as changed.
 * @param {string} today Today.
 * @returns {string | null} Refusal, none.
 */
export function movedIssueRefusal(schedule: IssuedSchedule | null, exceptions: readonly RuleException[], start: string, today: string): string | null {
  const stored = schedule?.rule ? ruleExceptions(schedule.rule) : [];
  /**
   * The exception sent on a day of the rule alone, if any.
   * @param {string} date Day of the rule.
   * @returns {RuleException | undefined} Exception.
   */
  const sentOn = (date: string) => exceptions.find((item) => item.date === date && !item.to);
  // An issued occurrence keeps its move as it is.
  for (const before of stored) {
    if (before.kind !== 'MOVED' || !before.startDate || !schedule || !wasIssued(schedule, today, before.date)) continue;
    const sent = sentOn(before.date);
    if (sent?.kind !== 'MOVED' || sent.startDate !== before.startDate) return MOVED_ISSUE_DONE;
  }
  for (const exception of exceptions) {
    if (exception.kind !== 'MOVED' || !exception.startDate) continue;
    if (exception.startDate < start) return MOVED_ISSUE_TOO_EARLY;
    const before = stored.find((item) => item.date === exception.date && !item.to);
    // Kept as it was: nothing more to check.
    if (before?.kind === 'MOVED' && before.startDate === exception.startDate) continue;
    if (!schedule) continue;
    if (exception.startDate < today) return MOVED_ISSUE_TOO_EARLY;
    if (wasIssued(schedule, today, exception.date)) return MOVED_ISSUE_DONE;
    if (issuedOn(schedule, today, exception.startDate)) return MOVED_ISSUE_DAY_DONE;
  }
  return null;
}

/**
 * Next issue date of a schedule once its repetition changed: its first issue date from its next issue date as stored
 * when that one is past (the invoices still to issue stay so), else from today (from its first date when later; from
 * tomorrow when invoices are issued today already: the invoices of a day are issued together), the occurrences already
 * issued left out.
 * @param {IssuedSchedule} before Schedule as stored.
 * @param {Recurrence} rule Rule changed, with its exceptions.
 * @param {string} start First date, as changed.
 * @param {string} today Today.
 * @returns {string | null} Date, null when the schedule is over.
 */
export function nextIssueAfterChange(before: IssuedSchedule, rule: Recurrence, start: string, today: string): string | null {
  const pending = before.nextDate && before.nextDate < today ? before.nextDate : today;
  const from = pending > start ? pending : start;
  const first = from === today && issuedOn(before, today, today) ? addDays(today, 1) : from;
  return issuedOccurrences(rule, start, first, addDays(first > today ? first : today, 800)).find((occurrence) => !wasIssued(before, today, occurrence.date))?.day ?? null;
}


/**
 * Next issue date of a schedule resumed or restored: its first issue date from today (from its next issue date when
 * later: those before it are issued), the dates that fell while it was paused or archived let go. Nothing was to issue
 * when it was paused or archived (`ISSUE_DUE_FIRST`): those dates are all of it.
 * @param {Recurrence} rule Rule, with its exceptions.
 * @param {string} start First date of the schedule.
 * @param {string | null} nextDate Next issue date as stored.
 * @param {string} today Today.
 * @returns {string | null} Date, null when the schedule is over.
 */
export function restartedNextDate(rule: Recurrence, start: string, nextDate: string | null, today: string): string | null {
  return nextIssueDate(rule, start, nextDate && nextDate > today ? nextDate : today);
}

/**
 * Makes an invoice recurring: it is copied as the model of the schedule (the invoice itself is unchanged).
 * @param {string} documentId Invoice used as the model.
 * @param {RecurringSettings} input Schedule.
 * @param {boolean} [draft] Created as a draft (checked the same). Optional. Default = active.
 * @returns {Promise<RecurringInvoice>} Recurring invoice.
 */
export async function createRecurringInvoice(documentId: string, input: RecurringSettings, draft = false): Promise<RecurringInvoice> {
  requirePro('facturation');
  const settings = parseInput(settingsSchema, input);
  const source = await findDocument(documentId);
  if (source.type !== 'INVOICE') throw clientError('BAD_USER_INPUT', 'Seule une facture peut être rendue récurrente.');
  refuseArchived(source);
  // Its repetition checked before the model is copied: a refused one leaves no model behind.
  const refusal = movedIssueRefusal(null, settings.exceptions ?? [], settings.startDate, parisToday());
  if (refusal) throw clientError('BAD_USER_INPUT', refusal);
  const repetition = repetitionData(settings.recurrence, settings.exceptions, [], settings.startDate);
  const template = await createDocument('INVOICE', withoutDeductions(await editableFields(source)), { status: 'TEMPLATE', collectionAccountId: await copiedCollectionAccount(source.collectionAccountId) });
  const rule = withExceptions(settings.recurrence, settings.exceptions ?? []);
  return prisma.recurringInvoice.create({
    data: {
      label: settings.label,
      templateId: template.id,
      ...repetition,
      startDate: parseDay(settings.startDate),
      nextDate: parseOptionalDay(nextIssueDate(rule, settings.startDate, settings.startDate)),
      active: settings.active,
      draft,
    },
  });
}

/**
 * Changes the schedule of a recurring invoice, only the fields sent (its repetition with its exceptions, its first
 * date…), the others kept, exceptions moving an invoice issued or to a day past refused (`movedIssueRefusal`); its
 * next issue date computed again once its repetition or first date change (`nextIssueAfterChange`), never on an issue
 * already made (its model is edited like a draft). Paused only with nothing to issue (`ISSUE_DUE_FIRST`); resumed, it
 * starts again from today (`restartedNextDate`).
 * @param {string} id Recurring invoice.
 * @param {RecurringChanges} input Fields changed.
 * @param {string} today Today.
 * @returns {Promise<RecurringInvoice>} Recurring invoice.
 */
export async function updateRecurringInvoice(id: string, input: RecurringChanges, today: string): Promise<RecurringInvoice> {
  const current = await findActive(prisma.recurringInvoice, id, 'Facture récurrente');
  const changes = parseInput(recurringInvoiceChangesSchema, input);
  if (changes.active === false && hasIssueDue(current, today)) throw clientError('BAD_USER_INPUT', ISSUE_DUE_FIRST);
  const resumed = changes.active === true && !current.active;
  const before: IssuedSchedule = { rule: storedRepetition(current.recurrence, current.exceptions), start: formatDay(current.startDate), nextDate: formatOptionalDay(current.nextDate) };
  const recurrence = changes.recurrence ?? storedRepetition(current.recurrence, [])!;
  const startDate = changes.startDate ?? before.start;
  // Its exceptions sent, else those it has.
  const exceptions = changes.exceptions ?? storedExceptions(current.exceptions);
  const refusal = changes.exceptions || changes.startDate ? movedIssueRefusal(before, exceptions, startDate, today) : null;
  if (refusal) throw clientError('BAD_USER_INPUT', refusal);
  // Its next issue date moves with its repetition, its first date or its resumption only.
  const rescheduled = changes.recurrence || changes.exceptions || changes.startDate;
  const rule = withExceptions(recurrence, exceptions);
  const next = resumed ? restartedNextDate(rule, startDate, before.nextDate, today) : rescheduled ? nextIssueAfterChange(before, rule, startDate, today) : before.nextDate;
  return prisma.recurringInvoice.update({
    where: { id },
    data: {
      ...changes,
      ...(rescheduled ? repetitionData(recurrence, exceptions, null, startDate) : {}),
      startDate: parseDay(startDate),
      nextDate: parseOptionalDay(next),
    },
  });
}

/**
 * Archive or restoration of recurring invoices (`setArchived`, before the change): archiving is refused while one has
 * invoices to issue (`ISSUE_DUE_FIRST`, the whole selection); restored, each starts again from today
 * (`restartedNextDate`).
 * @param {readonly string[]} ids Recurring invoices whose state changes.
 * @param {boolean} archived Archived (else restored).
 * @param {string} today Today.
 * @returns {Promise<void>}
 */
export async function settleRecurringArchive(ids: readonly string[], archived: boolean, today: string): Promise<void> {
  if (!ids.length) return;
  const recurring = await prisma.recurringInvoice.findMany({ where: { id: { in: [...ids] } } });
  if (archived) {
    if (recurring.some((item) => hasIssueDue(item, today))) throw clientError('BAD_USER_INPUT', ISSUE_DUE_FIRST);
    return;
  }
  // Written before the restoration is saved: should it fail, the schedule stays archived (nothing to issue) and a later
  // restoration computes it again.
  for (const item of recurring) {
    const rule = storedRepetition(item.recurrence, item.exceptions);
    if (!rule) continue;
    const next = restartedNextDate(rule, formatDay(item.startDate), formatOptionalDay(item.nextDate), today);
    await prisma.recurringInvoice.update({ where: { id: item.id }, data: { nextDate: parseOptionalDay(next) } });
  }
}

/**
 * Refuses to make drafts of recurring invoices while one has invoices to issue (BAD_USER_INPUT `ISSUE_DUE_FIRST`, the
 * whole selection), as a pause: those due are issued or cancelled first. Made active, nothing to check.
 * @param {readonly string[]} ids Recurring invoices whose state changes.
 * @param {boolean} draft Made drafts (else active).
 * @returns {Promise<void>}
 */
export async function assertRecurringDraftable(ids: readonly string[], draft: boolean): Promise<void> {
  if (!draft) return;
  const today = parisToday();
  const recurring = await prisma.recurringInvoice.findMany({ where: { id: { in: [...ids] } }, select: { active: true, archivedAt: true, draft: true, nextDate: true } });
  if (recurring.some((item) => hasIssueDue(item, today))) throw clientError('BAD_USER_INPUT', ISSUE_DUE_FIRST);
}

/**
 * Deletes a recurring invoice and its model (the invoices it issued are kept).
 * @param {string} id Recurring invoice.
 * @returns {Promise<void>}
 */
export async function deleteRecurringInvoice(id: string): Promise<void> {
  const recurring = await findOrNotFound(prisma.recurringInvoice, id, 'Facture récurrente');
  await prisma.accountingDocument.delete({ where: { id: recurring.templateId } });
}

/** Refusal of an issue that is not the next one due of its schedule (issued already, or not due yet). */
export const NOT_NEXT_ISSUE = 'Cette facture n’est pas la prochaine à émettre.';

/** Refusal of an issue of a paused schedule. */
export const PAUSED_ISSUE = 'Une facture récurrente en pause n’émet rien : réactivez-la d’abord.';

/** Refusal of an issue of a schedule that is a draft. */
export const DRAFT_ISSUE = 'Facture récurrente en brouillon : rendez-la active pour l’émettre.';

/**
 * Whether a schedule has invoices to issue (« À émettre »): active (not paused), neither archived nor a draft, its next
 * issue date today or past.
 * @param {{ active: boolean, archivedAt: Date | null, draft: boolean, nextDate: Date | null }} recurring Schedule as stored.
 * @param {string} today Today.
 * @returns {boolean} Something to issue.
 */
export function hasIssueDue(recurring: { active: boolean; archivedAt: Date | null; draft: boolean; nextDate: Date | null }, today: string): boolean {
  const next = formatOptionalDay(recurring.nextDate);
  return recurring.active && !recurring.archivedAt && !recurring.draft && next !== null && next <= today;
}

/**
 * Issues, as drafts, the invoices of the next issue date of a recurring invoice, asked by the user (nothing is issued
 * on its own): one per occurrence issued that day (one of another day of its rule moved there too), from its model, the
 * date of the invoice the issue date, or that of the latest final or imported invoice when later (`latestIssueDate`: a draft is
 * never dated before it), its due date shifted as much; client and project kept even archived. Its next
 * issue date then moves to the following one (`nextIssueDate`), claimed first so that an issue is never made twice;
 * a failed issue removes the drafts it made and gives the day back.
 * Refused on an archived, paused or draft schedule (`PAUSED_ISSUE`, `DRAFT_ISSUE`), or when the day sent is not its
 * next issue date due (`NOT_NEXT_ISSUE`).
 * @param {string} id Recurring invoice.
 * @param {string} issueDate Issue date, its next one.
 * @param {string} today Today.
 * @returns {Promise<string[]>} Invoices created (drafts).
 */
export async function issueRecurringInvoice(id: string, issueDate: string, today: string): Promise<string[]> {
  const recurring = await findActive(prisma.recurringInvoice, id, 'Facture récurrente');
  if (!recurring.active) throw clientError('BAD_USER_INPUT', PAUSED_ISSUE);
  if (recurring.draft) throw clientError('BAD_USER_INPUT', DRAFT_ISSUE);
  const rule = storedRepetition(recurring.recurrence, recurring.exceptions);
  if (!rule || !hasIssueDue(recurring, today) || formatOptionalDay(recurring.nextDate) !== issueDate) throw clientError('BAD_USER_INPUT', NOT_NEXT_ISSUE);
  const start = formatDay(recurring.startDate);
  const next = nextIssueDate(rule, start, addDays(issueDate, 1));
  // Claimed before the invoices are made: a second click, sent at the same time, finds it moved.
  const claimed = await prisma.recurringInvoice.updateMany({ where: { id, nextDate: parseDay(issueDate) }, data: { nextDate: parseOptionalDay(next) } });
  if (!claimed.count) throw clientError('BAD_USER_INPUT', NOT_NEXT_ISSUE);
  const created: string[] = [];
  try {
    const template = await findDocument(recurring.templateId);
    // A deposit is deducted once: an invoice issued deducts none, even when its model still does.
    const fields = withoutDeductions(await editableFields(template));
    // Never before the latest final or imported invoice (documents follow each other in time as their numbers do).
    const latest = await latestIssueDate('INVOICE', null);
    const dated = latest && latest > issueDate ? latest : issueDate;
    const shift = daysBetween(fields.issueDate, dated);
    // One invoice per occurrence issued that day, all of the same date.
    const occurrences = issuedOccurrences(rule, start, issueDate, issueDate);
    // Its account of collection while it is open, else the one by default.
    const collectionAccountId = await copiedCollectionAccount(template.collectionAccountId);
    for (let index = 0; index < occurrences.length; index += 1) {
      const invoice = await createDocument('INVOICE', { ...fields, issueDate: dated, dueDate: fields.dueDate ? addDays(fields.dueDate, shift) : null }, { recurringId: id, inherited: true, collectionAccountId });
      created.push(invoice.id);
    }
    return created;
  } catch (error) {
    // Nothing issued: the drafts made already are removed and the day stays to issue (unless changed meanwhile).
    if (created.length) await prisma.accountingDocument.deleteMany({ where: { id: { in: created } } });
    await prisma.recurringInvoice.updateMany({ where: { id, nextDate: parseOptionalDay(next) }, data: { nextDate: parseDay(issueDate) } });
    throw error;
  }
}
