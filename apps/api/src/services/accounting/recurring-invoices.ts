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
} from '@ordo/shared';
import { repetitionData } from '../core/repetition';
import { z } from 'zod';
import { prisma } from '../../db';
import { parisToday } from '../../today';
import type { RecurringInvoice } from '../../generated/prisma/client';
import { clientError, parseInput } from '../../graphql/errors';
import { createDocument, editableFields, finalizeDocument, findDocument } from './accounting-documents';
import { schedulePerWorkspace } from '../workspaces/workspaces';
import { requirePro } from '../workspaces/workspaces';
import { assertActive, refuseArchived } from '../core/archive';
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

/** A schedule as stored, before a change: its rule with its exceptions, its first date, its next issue date. */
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

/** Refusal of an occurrence moved to a day whose invoices are issued already (today, once the hourly run has passed). */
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
 * Next issue date of a schedule once its repetition changed: its first issue date from today (from its first date
 * when later; from tomorrow when invoices are issued today already: the run issues every invoice of its day), the
 * occurrences already issued left out. Those due before today and not issued yet (the hourly run not passed) are let go.
 * @param {IssuedSchedule} before Schedule as stored.
 * @param {Recurrence} rule Rule changed, with its exceptions.
 * @param {string} start First date, as changed.
 * @param {string} today Today.
 * @returns {string | null} Date, null when the schedule is over.
 */
export function nextIssueAfterChange(before: IssuedSchedule, rule: Recurrence, start: string, today: string): string | null {
  const from = today > start ? today : start;
  const first = from === today && issuedOn(before, today, today) ? addDays(today, 1) : from;
  return issuedOccurrences(rule, start, first, addDays(first, 800)).find((occurrence) => !wasIssued(before, today, occurrence.date))?.day ?? null;
}

/**
 * Makes an invoice recurring: it is copied as the model of the schedule (the invoice itself is unchanged).
 * @param {string} documentId Invoice used as the model.
 * @param {RecurringSettings} input Schedule.
 * @returns {Promise<RecurringInvoice>} Recurring invoice.
 */
export async function createRecurringInvoice(documentId: string, input: RecurringSettings): Promise<RecurringInvoice> {
  requirePro('facturation');
  const settings = parseInput(settingsSchema, input);
  const source = await findDocument(documentId);
  if (source.type !== 'INVOICE') throw clientError('BAD_USER_INPUT', 'Seule une facture peut être rendue récurrente.');
  refuseArchived(source);
  // Its repetition checked before the model is copied: a refused one leaves no model behind.
  const refusal = movedIssueRefusal(null, settings.exceptions ?? [], settings.startDate, parisToday());
  if (refusal) throw clientError('BAD_USER_INPUT', refusal);
  const repetition = repetitionData(settings.recurrence, settings.exceptions, [], settings.startDate);
  const template = await createDocument('INVOICE', await editableFields(source), { status: 'TEMPLATE' });
  const rule = withExceptions(settings.recurrence, settings.exceptions ?? []);
  return prisma.recurringInvoice.create({
    data: {
      label: settings.label,
      templateId: template.id,
      ...repetition,
      startDate: parseDay(settings.startDate),
      nextDate: parseOptionalDay(nextIssueDate(rule, settings.startDate, settings.startDate)),
      autoFinalize: settings.autoFinalize,
      active: settings.active,
    },
  });
}

/**
 * Changes the schedule of a recurring invoice, only the fields sent (its repetition with its exceptions, its first
 * date…), the others kept, exceptions moving an invoice issued or to a day past refused (`movedIssueRefusal`); its
 * next issue date computed again once its repetition, first date or state change (`nextIssueAfterChange`), never on an
 * issue already made (its model is edited like a draft).
 * @param {string} id Recurring invoice.
 * @param {RecurringChanges} input Fields changed.
 * @param {string} today Today.
 * @returns {Promise<RecurringInvoice>} Recurring invoice.
 */
export async function updateRecurringInvoice(id: string, input: RecurringChanges, today: string): Promise<RecurringInvoice> {
  await assertActive(prisma.recurringInvoice, id, 'Facture récurrente');
  const current = await findOrNotFound(prisma.recurringInvoice, id, 'Facture récurrente');
  const changes = parseInput(recurringInvoiceChangesSchema, input);
  const before: IssuedSchedule = { rule: storedRepetition(current.recurrence, current.exceptions), start: formatDay(current.startDate), nextDate: formatOptionalDay(current.nextDate) };
  const recurrence = changes.recurrence ?? storedRepetition(current.recurrence, [])!;
  const startDate = changes.startDate ?? before.start;
  // Its exceptions sent, else those it has.
  const exceptions = changes.exceptions ?? storedExceptions(current.exceptions);
  const refusal = changes.exceptions || changes.startDate ? movedIssueRefusal(before, exceptions, startDate, today) : null;
  if (refusal) throw clientError('BAD_USER_INPUT', refusal);
  // Its next issue date moves with its repetition, its first date or its state only (a label changed issues nothing again).
  const rescheduled = changes.recurrence || changes.exceptions || changes.startDate || (changes.active !== undefined && changes.active !== current.active);
  const next = rescheduled ? nextIssueAfterChange(before, withExceptions(recurrence, exceptions), startDate, today) : before.nextDate;
  return prisma.recurringInvoice.update({
    where: { id },
    data: {
      ...changes,
      ...(changes.recurrence || changes.exceptions || changes.startDate ? repetitionData(recurrence, exceptions, null, startDate) : {}),
      startDate: parseDay(startDate),
      nextDate: parseOptionalDay(next),
    },
  });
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

/**
 * Moves the schedules of the archived recurring invoices past today without issuing anything: restored, they go on
 * from their next date to come rather than catching up the dates missed while archived.
 * @param {string} today Today.
 * @returns {Promise<void>}
 */
async function skipArchivedDates(today: string): Promise<void> {
  const archived = await prisma.recurringInvoice.findMany({ where: { archivedAt: { not: null }, nextDate: { lte: parseDay(today) } } });
  for (const recurring of archived) {
    const rule = storedRepetition(recurring.recurrence, recurring.exceptions);
    if (!rule) continue;
    const next = nextIssueDate(rule, formatDay(recurring.startDate), addDays(today, 1));
    await prisma.recurringInvoice.update({ where: { id: recurring.id }, data: { nextDate: parseOptionalDay(next) } });
  }
}

/**
 * Issues the invoices that are due: one per past issue date not issued yet (catching up after a stop), as
 * drafts or final invoices. Dates of the invoice follow the issue date. An archived recurring invoice issues none.
 * @param {string} today Today.
 * @returns {Promise<number>} Invoices issued.
 */
export async function issueDueInvoices(today: string): Promise<number> {
  await skipArchivedDates(today);
  const due = await prisma.recurringInvoice.findMany({ where: { active: true, archivedAt: null, nextDate: { lte: parseDay(today) } } });
  let issued = 0;
  for (const recurring of due) {
    const rule = storedRepetition(recurring.recurrence, recurring.exceptions);
    if (!rule) continue;
    const start = formatDay(recurring.startDate);
    let next: string | null = formatOptionalDay(recurring.nextDate);
    // A long stop does not flood the drafts: at most 24 issue dates per schedule and run.
    for (let count = 0; next && next <= today && count < 24; count += 1) {
      // Every occurrence issued that day (one moved there from another day of its rule too).
      for (const occurrence of issuedOccurrences(rule, start, next, next)) {
        const template = await findDocument(recurring.templateId);
        const fields = await editableFields(template);
        const shift = daysBetween(fields.issueDate, occurrence.day);
        const invoice = await createDocument('INVOICE', { ...fields, issueDate: occurrence.day, dueDate: fields.dueDate ? addDays(fields.dueDate, shift) : null }, { recurringId: recurring.id, inherited: true });
        if (recurring.autoFinalize) await finalizeDocument(invoice.id).catch((error: unknown) => console.warn('Facture récurrente non validée.', error));
        issued += 1;
      }
      next = nextIssueDate(rule, start, addDays(next, 1));
      await prisma.recurringInvoice.update({ where: { id: recurring.id }, data: { nextDate: parseOptionalDay(next) } });
    }
  }
  return issued;
}

/**
 * Issues the due recurring invoices now, then every hour.
 * @returns {void}
 */
export function scheduleRecurringInvoices(): void {
  schedulePerWorkspace('Factures récurrentes', () => issueDueInvoices(parisToday()), { delay: 20_000, interval: 3_600_000, kind: 'PRO' });
}
