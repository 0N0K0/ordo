import { formatMoney, percentOf, round2, toCents } from './accounting-documents';
import { mapById, sumOf } from '../core/collections';
import { clipText, escapeText } from '../core/text';
import { z } from 'zod';
import { linkedDocumentIdsSchema, linkedDocumentsFields } from '../core/documents';
import { END_AFTER_START, endsAfter, markdownSchema, optionalPlainText, optionalText, personNameSchema, requiredText } from '../core/rules';
import { monthFromIndex, monthIndex } from '../dates/months';
import { printedDay } from '../dates/days';
import { recurrenceSchema, takingPlaceDates, type Recurrence } from '../dates/recurrence';
import { changedAmountOn, itemExceptionsSchema } from '../dates/rule-exceptions';
import { daySchema, isRealDay } from '../dates/times';
import { colorSchema, optionalColorSchema } from '../core/workspace';
import { twoDigits } from '../core/numbers';
import { plannedSlots, type WorkScheduleRule } from '../calendar/work-schedules';
import { personDetailsChangesSchema } from '../people/person-details';

/** Documents a tracking status applies to: quotes or invoices. */
export const DOCUMENT_STATUS_SCOPES = ['QUOTE', 'INVOICE'] as const;
export type DocumentStatusScope = (typeof DOCUMENT_STATUS_SCOPES)[number];
export const DOCUMENT_STATUS_CATEGORIES = ['TO_SEND', 'SENT', 'ACCEPTED', 'REFUSED', 'PAID', 'CREDIT_DUE'] as const;
export type DocumentStatusCategory = (typeof DOCUMENT_STATUS_CATEGORIES)[number];

/** Categories a scope uses, with their meaning. */
export const STATUS_CATEGORIES_BY_SCOPE: Record<DocumentStatusScope, { value: DocumentStatusCategory; label: string }[]> = {
  QUOTE: [
    { value: 'TO_SEND', label: 'À envoyer' },
    { value: 'SENT', label: 'Envoyé' },
    { value: 'ACCEPTED', label: 'Accepté' },
    { value: 'REFUSED', label: 'Refusé' },
  ],
  INVOICE: [
    { value: 'TO_SEND', label: 'À envoyer' },
    { value: 'SENT', label: 'Envoyée' },
    { value: 'PAID', label: 'Payée' },
    { value: 'CREDIT_DUE', label: 'Avoir à créer' },
  ],
};

const amount = z.number({ error: 'Montant attendu.' }).min(-99_999_999, 'Montant trop grand.').max(99_999_999, 'Montant trop grand.');
export const treasuryAccountSchema = z.object({
  label: requiredText(),
  openingBalance: amount,
  openingDate: daySchema(),
});
export type TreasuryAccountInput = z.input<typeof treasuryAccountSchema>;

const treasuryAllocationSchema = z
  .object({
    documentId: z.string().nullable(),
    importedDocumentId: z.string().nullable(),
    amount: z.number({ error: 'Montant attendu.' }).positive('Montant positif attendu.').max(99_999_999, 'Montant trop grand.'),
  })
  .refine((allocation) => Boolean(allocation.documentId) !== Boolean(allocation.importedDocumentId), 'Choisissez un document.');
export type TreasuryAllocationInput = z.input<typeof treasuryAllocationSchema>;

/** Directions of a treasury movement. */
export const TREASURY_DIRECTIONS = ['IN', 'OUT'] as const;
export type TreasuryDirection = (typeof TREASURY_DIRECTIONS)[number];

/**
 * Direction of a signed amount, as the API tells it: money in when positive, out otherwise (an amount of 0 included).
 * @param {number} amount Signed amount.
 * @returns {TreasuryDirection} Direction.
 */
export function directionOf(amount: number): TreasuryDirection {
  // eslint-disable-next-line no-restricted-syntax -- directionOf itself.
  return amount > 0 ? 'IN' : 'OUT';
}

/** Label of a treasury item (an account, a category…). */
const label = requiredText();
/** Name of a person (a counterparty, a relation). */
const name = personNameSchema;

/** Category of entries, for money in or out, possibly under a parent of the same direction. */
export const treasuryCategorySchema = z.object({
  label,
  color: optionalColorSchema.optional(),
  direction: z.enum(TREASURY_DIRECTIONS),
  parentId: z.string().nullable(),
});
export type TreasuryCategoryInput = z.input<typeof treasuryCategorySchema>;

/** Payment method, usable for money in, out or both. */
export const treasuryPaymentMethodSchema = z
  .object({ label, incoming: z.boolean(), outgoing: z.boolean() })
  .refine((method) => method.incoming || method.outgoing, { path: ['incoming'], message: 'Choisissez au moins un sens.' });
export type TreasuryPaymentMethodInput = z.input<typeof treasuryPaymentMethodSchema>;

/** Payer or payee that is not a client. */
export const treasuryCounterpartySchema = z.object({ name, note: optionalPlainText() });
export type TreasuryCounterpartyInput = z.input<typeof treasuryCounterpartySchema>;

/** How a line of split shares the amount: an amount or a percentage. */
export const TREASURY_LINE_MODES = ['AMOUNT', 'PERCENT'] as const;
export type TreasuryLineMode = (typeof TREASURY_LINE_MODES)[number];

/**
 * Part of an entry: a signed amount, or a signed percentage of the entry amount; for a member, in a category and a
 * context, for a project, with its supporting documents and its links (lines of other entries, or whole entries
 * without lines).
 */
const treasuryEntryLineSchema = z
  .object({
    /** Line kept (its links from other entries stay); none for a new line. */
    id: z.string().nullish(),
    label: optionalText(),
    mode: z.enum(TREASURY_LINE_MODES),
    value: z.number({ error: 'Valeur attendue.' }),
    memberId: z.string().nullable(),
    /** A relation (out of the team or household) instead of a member: loan, gift… */
    relationId: z.string().nullish(),
    /** Loan with the relation: money out lends (or repays), money in borrows (or is repaid). */
    loan: z.boolean().default(false),
    /** Own day of the line (a purchase paid by a deferred debit card); none: the day of the entry. */
    date: daySchema().nullish(),
    categoryId: z.string().nullable(),
    contextId: z.string().nullable(),
    projectId: z.string().nullish(),
    ...linkedDocumentsFields,
    linkedLineIds: z.array(z.string()).max(50, '50 liens maximum.').default([]),
    linkedEntryIds: z.array(z.string()).max(50, '50 liens maximum.').default([]),
  })
  .superRefine((line, context) => {
    if (line.value === 0) context.addIssue({ code: 'custom', path: ['value'], message: 'La valeur ne peut pas être nulle.' });
    if (line.memberId && line.relationId) context.addIssue({ code: 'custom', path: ['memberId'], message: 'Un membre ou une relation, pas les deux.' });
    if (line.loan && !line.relationId) context.addIssue({ code: 'custom', path: ['loan'], message: 'Un prêt se fait avec une relation.' });
    const limit = line.mode === 'PERCENT' ? 1000 : 99_999_999;
    if (Math.abs(line.value) > limit) context.addIssue({ code: 'custom', path: ['value'], message: line.mode === 'PERCENT' ? '1 000 % au plus.' : 'Montant trop grand.' });
  });
export type TreasuryEntryLineInput = z.input<typeof treasuryEntryLineSchema>;

/**
 * Signed amount of a line of an entry, in cents: a percentage is of the entry amount.
 * @param {number} entryAmount Signed amount of the entry.
 * @param {{ mode: TreasuryLineMode, value: number }} line Line.
 * @returns {number} Cents.
 */
export function lineCents(entryAmount: number, line: { mode: TreasuryLineMode; value: number }): number {
  return line.mode === 'PERCENT' ? percentOf(toCents(entryAmount), line.value) : toCents(line.value);
}

/**
 * Amounts of the lines of an entry, and what they leave ("not split"): a percentage is of the entry amount.
 * @param {number} entryAmount Signed amount of the entry.
 * @param {readonly { mode: TreasuryLineMode, value: number }[]} lines Lines.
 * @returns {{ amounts: number[], remainder: number }} Signed amounts of the lines and remainder, in cents.
 */
export function splitAmounts(entryAmount: number, lines: readonly { mode: TreasuryLineMode; value: number }[]): { amounts: number[]; remainder: number } {
  const total = toCents(entryAmount);
  const amounts = lines.map((line) => lineCents(entryAmount, line));
  return { amounts, remainder: total - sumOf(amounts, (value) => value) };
}

/** Person out of the team or household (friend, family, partner…) a line or a budget can be for. */
export const treasuryRelationSchema = z.object({
  name,
  note: optionalPlainText(),
  /** Contributor this person also is, if any (not a member). */
  contributorId: z.string().nullish(),
  /** Birth date, birthday reminders, email addresses, phones; omitted: left unchanged (none for a new one). */
  ...personDetailsChangesSchema.shape,
});
export type TreasuryRelationInput = z.input<typeof treasuryRelationSchema>;

/** Context of spending, not in a tree; a line without context is everyday spending. */
export const treasuryContextSchema = z.object({
  label: requiredText(),
  color: colorSchema,
});

/** Name of the absence of context: everyday spending. */
export const EVERYDAY_CONTEXT = 'Quotidien';
export type TreasuryContextInput = z.input<typeof treasuryContextSchema>;

/** Éphéméride of a kind that is a context of the budget: one of the periods of that context. */
export interface ContextEphemeris {
  contextId: string;
  rule: WorkScheduleRule;
}

/**
 * Context proposed on a day, from the éphémérides of the contexts (they replace the planned periods): the
 * context of the éphémérides with slots that day (whole day or hours) when they all are of one context (several of it
 * still are one), none when several contexts cover the day (two contexts at once: the user chooses) or
 * none does (everyday spending). The answer of each day is kept.
 * @param {readonly ContextEphemeris[]} ephemerides Éphémérides of the contexts.
 * @returns {(date: string) => string | null} Context id of a day.
 */
export function contextPlanner(ephemerides: readonly ContextEphemeris[]): (date: string) => string | null {
  const byDay = new Map<string, string | null>();
  return (date) => {
    if (!byDay.has(date)) {
      const covering = new Set(
        ephemerides
          .filter(({ rule }) => rule.startDate <= date && (!rule.endDate || date <= rule.endDate) && plannedSlots([rule], date, date).length > 0)
          .map(({ contextId }) => contextId),
      );
      byDay.set(date, covering.size === 1 ? [...covering][0] : null);
    }
    return byDay.get(date) ?? null;
  };
}

const monthSchema = z.string().regex(/^\d{4}-\d{2}$/, 'Mois invalide.');

/** Budget of a month (possibly repeated) for a member, a context and a category. */
export const treasuryBudgetSchema = z
  .object({
    /** YYYY-MM. */
    month: monthSchema,
    /** None: the app user (unless for a relation). */
    memberId: z.string().nullable(),
    /** A relation (out of the team or household) instead of a member. */
    relationId: z.string().nullish(),
    /** None: everyday spending. */
    contextId: z.string().nullable(),
    categoryId: z.string({ error: 'La catégorie est requise.' }).min(1, 'La catégorie est requise.'),
    amount: z.number({ error: 'Montant attendu.' }).positive('Montant positif attendu.').max(99_999_999, 'Montant trop grand.'),
    /** Every n months; none: that month only. */
    repeatEvery: z.number().int().min(1).max(24).nullable(),
    /** Last month (YYYY-MM), included; none: no end. */
    repeatUntil: monthSchema.nullable(),
  })
  .refine((budget) => !budget.repeatEvery || endsAfter(budget.month, budget.repeatUntil), { path: ['repeatUntil'], message: END_AFTER_START })
  .refine((budget) => !budget.memberId || !budget.relationId, { path: ['memberId'], message: 'Un membre ou une relation, pas les deux.' });
export type TreasuryBudgetInput = z.input<typeof treasuryBudgetSchema>;

/**
 * Months a budget applies to within a range.
 * @param {{ month: string, repeatEvery: number | null, repeatUntil: string | null }} budget First month (YYYY-MM), repetition.
 * @param {string} from First month of the range (YYYY-MM).
 * @param {string} to Last month of the range (YYYY-MM).
 * @returns {string[]} Months (YYYY-MM).
 */
export function budgetMonths(budget: { month: string; repeatEvery: number | null; repeatUntil: string | null }, from: string, to: string): string[] {
  const start = monthIndex(budget.month);
  if (!budget.repeatEvery) return budget.month >= from && budget.month <= to ? [budget.month] : [];
  const last = Math.min(monthIndex(to), budget.repeatUntil ? monthIndex(budget.repeatUntil) : Infinity);
  const months: string[] = [];
  // First repetition in the range.
  let current = start + Math.max(0, Math.ceil((monthIndex(from) - start) / budget.repeatEvery)) * budget.repeatEvery;
  for (; current <= last; current += budget.repeatEvery) months.push(monthFromIndex(current));
  return months;
}

/** An occurrence of a repeated forecast still expected: the day of its rule, and its other amount when « modifiée ». */
export interface ExpectedOccurrence {
  /** Day of the rule (the one its exception, or the actual entry realizing it, is written on). */
  date: string;
  /** Amount of its exception « modifiée » (`changedAmountOn`); none: the forecast's own. */
  amount: number | null;
}

/**
 * Occurrences of a repeated forecast still expected between two days (included): those taking place
 * (`takingPlaceDates`: neither « supprimées » nor « annulées »), but those an actual entry realizes (they took place:
 * they count in « N fois », the series does not lengthen; they are no longer expected), each with its other amount
 * when « modifiée ». Read by `forecastOccurrences`.
 * @param {Recurrence} rule Rule of the forecast, read with its exceptions (`storedRepetition`).
 * @param {string} start First day of the forecast.
 * @param {string} from First day.
 * @param {string} to Last day, included.
 * @param {readonly string[]} realized Days of the rule realized by actual entries (`realizedDate` of each).
 * @returns {ExpectedOccurrence[]} Occurrences, in order.
 */
export function expectedOccurrences(rule: Recurrence, start: string, from: string, to: string, realized: readonly string[]): ExpectedOccurrence[] {
  const done = new Set(realized);
  // eslint-disable-next-line no-restricted-syntax -- the brick the rule points to.
  return takingPlaceDates(rule, start, from, to)
    .filter((date) => !done.has(date))
    .map((date) => ({ date, amount: changedAmountOn(rule, date) }));
}

/** A forecast as `forecastOccurrences` reads it. */
export interface OccurringForecast {
  /** First day. */
  date: string;
  /** Its amount (signed, euros). */
  amount: number;
  /** Its rule read with its exceptions (`storedRepetition`); none: a simple forecast. */
  rule: Recurrence | null;
  /** Days of the rule realized by actual entries (`realizedDate` of each). */
  realized: readonly string[];
}

/**
 * Occurrences of a forecast expected between two days (included), each with its amount: a repeated one, its
 * occurrences still expected (`expectedOccurrences`: neither « annulées » nor realized by an actual entry, each with
 * its other amount when « modifiée »); a simple one, its date when it is at most the last day and, unless `overdue`, at
 * least the first. What the projection, the budgets and the import of a statement expect of a forecast.
 * @param {OccurringForecast} forecast Forecast.
 * @param {string} from First day.
 * @param {string} to Last day, included.
 * @param {boolean} [overdue] A simple forecast dated before the first day is still expected. Optional. Default = false.
 * @returns {{ date: string, amount: number }[]} Occurrences, in order.
 */
export function forecastOccurrences(forecast: OccurringForecast, from: string, to: string, overdue = false): { date: string; amount: number }[] {
  if (!forecast.rule) return forecast.date <= to && (overdue || forecast.date >= from) ? [{ date: forecast.date, amount: forecast.amount }] : [];
  return expectedOccurrences(forecast.rule, forecast.date, from, to, forecast.realized).map((occurrence) => ({ date: occurrence.date, amount: occurrence.amount ?? forecast.amount }));
}

/** Statuses of a treasury entry: done or expected. */
export const TREASURY_ENTRY_STATUSES = ['ACTUAL', 'FORECAST'] as const;

export const treasuryEntrySchema = z
  .object({
    accountId: z.string().min(1, 'Le compte est requis.'),
    status: z.enum(TREASURY_ENTRY_STATUSES),
    /** Execution date. */
    date: daySchema(),
    valueDate: daySchema().nullable(),
    label: requiredText(),
    amount: amount.refine((value) => value !== 0, 'Le montant ne peut pas être nul.'),
    categoryId: z.string().nullable(),
    methodId: z.string().nullable(),
    /** Payer or payee: a client or another counterparty, not both. */
    clientId: z.string().nullable(),
    counterpartyId: z.string().nullable(),
    projectId: z.string().nullable(),
    note: markdownSchema,
    /** Page about it on the internet (an online order…). */
    url: z
      .union([z.url({ protocol: /^https?$/, error: 'Lien invalide (http ou https).' }), z.literal('')])
      .transform((value) => value || null)
      .nullish(),
    /** Forecast only: its repetition, its rhythm alone. */
    recurrence: recurrenceSchema.nullable(),
    /** Forecast only: exceptions of its repetition, kept with it (never in its rule); omitted: those it has. */
    exceptions: itemExceptionsSchema.optional(),
    /** Actual only: documents it settles. */
    allocations: z.array(treasuryAllocationSchema).max(50, '50 documents maximum.'),
    /** Linked entries (both ways). */
    linkedEntryIds: z.array(z.string()).max(50, '50 mouvements liés maximum.'),
    /** Supporting documents: of the library, or of a project. */
    libraryDocumentIds: linkedDocumentIdsSchema,
    projectResourceIds: linkedDocumentIdsSchema,
    /** Split of the amount; what the lines leave is "not split". */
    lines: z.array(treasuryEntryLineSchema).max(50, '50 lignes maximum.').default([]),
  })
  .superRefine((entry, context) => {
    if (entry.status === 'ACTUAL' && entry.recurrence) {
      context.addIssue({ code: 'custom', path: ['recurrence'], message: 'Seul un mouvement prévu peut se répéter.' });
    }
    if (entry.status === 'FORECAST' && entry.allocations.length) {
      context.addIssue({ code: 'custom', path: ['allocations'], message: 'Seul un mouvement réel règle des documents.' });
    }
    if (entry.clientId && entry.counterpartyId) {
      context.addIssue({ code: 'custom', path: ['counterpartyId'], message: 'Choisissez un client ou un tiers, pas les deux.' });
    }
    // A split entry carries its category, project, links and documents on its lines.
    if (entry.lines.length) {
      const onLines = 'Décomposé : à préciser sur les lignes.';
      if (entry.categoryId) context.addIssue({ code: 'custom', path: ['categoryId'], message: onLines });
      if (entry.projectId) context.addIssue({ code: 'custom', path: ['projectId'], message: onLines });
      if (entry.linkedEntryIds.length) context.addIssue({ code: 'custom', path: ['linkedEntryIds'], message: onLines });
      if (entry.libraryDocumentIds.length || entry.projectResourceIds.length) context.addIssue({ code: 'custom', path: ['libraryDocumentIds'], message: onLines });
    }
    const allocated = sumOf(entry.allocations, (allocation) => toCents(allocation.amount));
    if (allocated > Math.abs(toCents(entry.amount))) {
      context.addIssue({ code: 'custom', path: ['allocations'], message: 'Les documents réglés dépassent le montant du mouvement.' });
    }
  });
export type TreasuryEntryInput = z.input<typeof treasuryEntrySchema>;

/** Payment (or refund) of one document, recorded from the document. */
export const documentPaymentSchema = z.object({
  accountId: z.string().min(1, 'Le compte est requis.'),
  date: daySchema(),
  amount: z.number({ error: 'Montant attendu.' }).positive('Montant positif attendu.').max(99_999_999, 'Montant trop grand.'),
  methodId: z.string().nullable(),
});
export type DocumentPaymentInput = z.input<typeof documentPaymentSchema>;


/** What the reminder of an unpaid invoice says. */
interface ReminderMailInput {
  /** Invoice or deposit invoice. */
  deposit: boolean;
  number: string;
  /** Total of the invoice and what is still due, in cents. */
  totalGross: number;
  balance: number;
  currency: string;
  /** YYYY-MM-DD. */
  dueDate: string | null;
  companyName: string;
  firstName: string | null;
}

/**
 * Reminder mail of an unpaid invoice: subject and HTML body (without signature), the invoice joined apart.
 * @param {ReminderMailInput} invoice Invoice.
 * @returns {{ subject: string, html: string }} Mail.
 */
export function reminderMail(invoice: ReminderMailInput): { subject: string; html: string } {
  const label = invoice.deposit ? 'Facture d’acompte' : 'Facture';
  const money = (cents: number) => formatMoney(cents, invoice.currency);
  const date = invoice.dueDate ? printedDay(invoice.dueDate) : null;
  return {
    subject: `Relance — ${label} ${invoice.number}${invoice.companyName ? ` — ${invoice.companyName}` : ''}`,
    html: [
      `<p>Bonjour${invoice.firstName ? ` ${escapeText(invoice.firstName)}` : ''},</p>`,
      `<p>Sauf erreur de notre part, notre ${invoice.deposit ? 'facture d’acompte' : 'facture'} n° ${escapeText(invoice.number)} d’un montant de ${escapeText(money(invoice.totalGross))}${date ? `, échue le ${date},` : ''} n’a pas encore été réglée : il reste ${escapeText(money(invoice.balance))} à payer.</p>`,
      '<p>Merci de bien vouloir procéder à son règlement dans les meilleurs délais. Vous la trouverez de nouveau ci-jointe.</p>',
      '<p>Si votre paiement a été effectué entre-temps, merci de ne pas tenir compte de ce message.</p>',
      '<p>Cordialement,</p>',
    ].join(''),
  };
}

/** Reminders sent at once: the mail account they are sent from. */
export const sendRemindersSchema = z.object({
  accountId: z.string().min(1, 'Choisissez la boîte d’envoi.'),
  documentIds: z.array(z.string()).min(1, 'Aucune facture choisie.').max(100, '100 factures maximum à la fois.'),
});

/** Movement of a chart of money in and out, with the movements it is linked to. */
interface LinkedMovement {
  id: string;
  /** Signed amount. */
  amount: number;
  linkedIds: readonly string[];
  /** Period of the chart it falls in (bucket); linked movements only offset each other within a period. */
  period: string;
}

/**
 * Amounts of movements once linked money in and out offset each other: in each group of linked movements
 * (directly or through others) of a same period, the smallest of the money in and the money out is removed from
 * both, in proportion to each movement. A money in linked to a money out of the same amount and period both
 * count as zero; unlinked movements keep their amount.
 * @param {LinkedMovement[]} movements Movements.
 * @returns {Map<string, number>} Remaining signed amount of each movement, by id.
 */
export function offsetLinkedMovements(movements: readonly LinkedMovement[]): Map<string, number> {
  const byId = mapById(movements);
  const parent = new Map(movements.map((movement) => [movement.id, movement.id]));
  /**
   * Representative of the group of a movement.
   * @param {string} id Movement id.
   * @returns {string} Root id.
   */
  const find = (id: string): string => {
    let root = id;
    while (parent.get(root) !== root) root = parent.get(root) as string;
    for (let current = id; current !== root;) {
      const next = parent.get(current) as string;
      parent.set(current, root);
      current = next;
    }
    return root;
  };
  for (const movement of movements) {
    for (const linkedId of movement.linkedIds) {
      const linked = byId.get(linkedId);
      if (!linked || linked.period !== movement.period) continue;
      const [a, b] = [find(movement.id), find(linkedId)];
      if (a !== b) parent.set(a, b);
    }
  }
  const groups = new Map<string, { incoming: number; outgoing: number }>();
  for (const movement of movements) {
    const group = groups.get(find(movement.id)) ?? { incoming: 0, outgoing: 0 };
    if (movement.amount > 0) group.incoming += movement.amount;
    else group.outgoing -= movement.amount;
    groups.set(find(movement.id), group);
  }
  const result = new Map<string, number>();
  for (const movement of movements) {
    const group = groups.get(find(movement.id)) as { incoming: number; outgoing: number };
    const offset = Math.min(group.incoming, group.outgoing);
    const side = movement.amount > 0 ? group.incoming : group.outgoing;
    result.set(movement.id, offset > 0 && side > 0 ? movement.amount * (1 - offset / side) : movement.amount);
  }
  return result;
}

/** Columns of a bank statement in CSV (indexes from 0), as mapped at an import. */
export const statementMappingSchema = z.object({
  separator: z.enum([';', ',', '\t']),
  encoding: z.enum(['utf-8', 'windows-1252']),
  /** Lines before the operations (titles…). */
  skipRows: z.number().int().min(0).max(50),
  dateColumn: z.number().int().min(0),
  dateFormat: z.enum(['DD/MM/YYYY', 'DD/MM/YY', 'YYYY-MM-DD', 'DD-MM-YYYY']),
  /** Columns joined into the label. */
  labelColumns: z.array(z.number().int().min(0)).min(1, 'Choisissez la colonne du libellé.').max(4),
  /** One signed amount column, or a debit and a credit column. */
  amountColumn: z.number().int().min(0).nullable(),
  debitColumn: z.number().int().min(0).nullable(),
  creditColumn: z.number().int().min(0).nullable(),
});
export type StatementMapping = z.infer<typeof statementMappingSchema>;

/** Operation read from a statement. */
export interface StatementRow {
  date: string;
  label: string;
  /** Signed: positive for money in. */
  amount: number;
}

/**
 * Cells of a CSV text: quoted cells may hold separators, line breaks and doubled quotes.
 * @param {string} text CSV text.
 * @param {string} separator Cell separator.
 * @returns {string[][]} Rows of cells.
 */
export function parseCsv(text: string, separator: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"' && cell === '') quoted = true;
    else if (char === separator) {
      row.push(cell);
      cell = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[index + 1] === '\n') index += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += char;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((cells) => cells.some((value) => value.trim() !== ''));
}

/**
 * Amount of a statement cell: "1 234,56", "-12.50", "12,50 €"… (empty: null).
 * @param {string | undefined} value Cell.
 * @returns {number | null} Amount.
 */
function statementAmount(value: string | undefined): number | null {
  const cleaned = (value ?? '').replace(/[\s\u00a0\u202f€]/g, '').replace(/^\+/, '');
  if (!cleaned) return null;
  // The last "," or "." is the decimal mark; the others group thousands.
  const decimal = Math.max(cleaned.lastIndexOf(','), cleaned.lastIndexOf('.'));
  const normalized = decimal >= 0 && cleaned.length - decimal - 1 <= 2 ? `${cleaned.slice(0, decimal).replace(/[.,]/g, '')}.${cleaned.slice(decimal + 1)}` : cleaned.replace(/[.,]/g, '');
  const amount = Number(normalized);
  return Number.isFinite(amount) ? round2(amount) : null;
}

/**
 * Date of a statement cell in its format (invalid: null).
 * @param {string | undefined} value Cell.
 * @param {StatementMapping['dateFormat']} format Format.
 * @returns {string | null} YYYY-MM-DD.
 */
function statementDate(value: string | undefined, format: StatementMapping['dateFormat']): string | null {
  const parts = (value ?? '').trim().split(/[/.-]/);
  if (parts.length !== 3) return null;
  const [first, month, day] = format === 'YYYY-MM-DD' ? parts : [parts[2], parts[1], parts[0]];
  let year = first;
  if (format === 'DD/MM/YY' || year.length === 2) year = `20${twoDigits(year)}`;
  const date = `${year.padStart(4, '0')}-${twoDigits(month)}-${twoDigits(day)}`;
  return isRealDay(date) ? date : null;
}

/**
 * Operations of a statement, read with its column mapping; lines without a valid date or amount are left out
 * (headers, totals…).
 * @param {string} text CSV text (decoded).
 * @param {StatementMapping} mapping Columns.
 * @returns {StatementRow[]} Operations.
 */
export function readStatement(text: string, mapping: StatementMapping): StatementRow[] {
  return parseCsv(text, mapping.separator)
    .slice(mapping.skipRows)
    .flatMap((cells) => {
      const date = statementDate(cells[mapping.dateColumn], mapping.dateFormat);
      const label = clipText(
        mapping.labelColumns
          .map((column) => (cells[column] ?? '').trim())
          .filter(Boolean)
          .join(' — ')
          .replace(/\s+/g, ' '),
      );
      let amount: number | null;
      if (mapping.amountColumn !== null) amount = statementAmount(cells[mapping.amountColumn]);
      else {
        const debit = mapping.debitColumn !== null ? statementAmount(cells[mapping.debitColumn]) : null;
        const credit = mapping.creditColumn !== null ? statementAmount(cells[mapping.creditColumn]) : null;
        amount = debit === null && credit === null ? null : (credit ?? 0) - Math.abs(debit ?? 0);
      }
      return date && label && amount ? [{ date, label, amount }] : [];
    });
}

/** Operations to create from a statement: each one new, or realizing a forecast. */
export const statementImportSchema = z.object({
  accountId: z.string().min(1),
  mapping: statementMappingSchema.nullable(),
  rows: z
    .array(
      z.object({
        date: daySchema(),
        label: requiredText(),
        amount: amount.refine((value) => value !== 0, 'Montant nul.'),
        /** Forecast it realizes (its occurrence of that date). */
        forecastId: z.string().nullish(),
        occurrence: daySchema().nullish(),
      }),
    )
    .min(1, 'Aucune opération à importer.')
    .max(2000, '2 000 opérations au plus.'),
});
export type StatementImportInput = z.input<typeof statementImportSchema>;
