import { addDays, DEFAULT_RECURRENCE, parisInstant, type Recurrence, round2, sumOf, twoDigits, weekdayOfDate } from '@ordo/shared';

// The demo data as one story, written as data: who, what, when (days counted from today). Pure: no database, so the
// coherence of the story is checked without one (`coherence.ts`, `test/demo-coherence.test.ts`); the loaders
// (`load-pro.ts`, `load-perso.ts`) create it through the services of the API.

/** Key of the user of the app, « Moi », among the people of a workspace. */
export const ME = 'moi';

/**
 * Days counted from today, as the fixtures date things: `const on = relativeDay(today); on(-3)`.
 * @param {string} today Today, YYYY-MM-DD.
 * @returns {(offset: number) => string} Day `offset` days after today (before when negative), YYYY-MM-DD.
 */
export function relativeDay(today: string): (offset: number) => string {
  return (offset) => addDays(today, offset);
}

/**
 * Days of the weeks around today: `weekDay(today)(-1, 5)` is the Friday of last week.
 * @param {string} today Today, YYYY-MM-DD.
 * @returns {(week: number, weekday: number) => string} Day of a week counted from the current one (1 Monday to 7 Sunday).
 */
export function weekDay(today: string): (week: number, weekday: number) => string {
  const monday = addDays(today, 1 - weekdayOfDate(today));
  return (week, weekday) => addDays(monday, week * 7 + weekday - 1);
}

/**
 * Instant at a Paris hour of a day (every hour of Ordo is a Paris hour).
 * @param {string} day Day, YYYY-MM-DD.
 * @param {number} hour Hour, 0 to 23.
 * @param {number} [minute] Minute. Optional. Default = 0.
 * @returns {Date} Instant.
 */
export function parisAt(day: string, hour: number, minute = 0): Date {
  return parisInstant(day, `${twoDigits(hour)}:${twoDigits(minute)}`);
}

/**
 * Repetition from the default one with some changes.
 * @param {Partial<Recurrence>} changes Changes.
 * @returns {Recurrence} Repetition.
 */
// eslint-disable-next-line no-restricted-syntax -- rule itself.
export const rule = (changes: Partial<Recurrence>): Recurrence => ({ ...DEFAULT_RECURRENCE, ...changes });

/**
 * Total of a list of items (a shopping list, the movement that paid it), to the cent.
 * @param {readonly { quantity: number, unitPrice: number }[]} items Items.
 * @returns {number} Total.
 */
export const itemsTotal = (items: readonly { quantity: number; unitPrice: number }[]): number => round2(sumOf(items, (item) => item.quantity * item.unitPrice));

/**
 * Days of a period, both included.
 * @param {string} from First day.
 * @param {string} to Last day.
 * @returns {string[]} Days.
 */
export function daysFrom(from: string, to: string): string[] {
  const days: string[] = [];
  for (let current = from; current <= to; current = addDays(current, 1)) days.push(current);
  return days;
}

/** A person of a workspace: a member of the team (PRO) or of the household (PERSO), or a contributor apart. */
export interface DemoPerson {
  key: string;
  name: string;
  color: string;
  /** A member of the team or the household (else a contributor only, as a freelancer). */
  member: boolean;
}

/** Person at a client. */
export interface DemoContact {
  firstName: string;
  lastName: string;
  email: string;
  jobTitle: string;
  phone: string;
  /** Service of the client the contact works in. Optional. */
  service?: string;
}

/** Client of the professional workspace. */
export interface DemoClient {
  key: string;
  name: string;
  color: string;
  kind: 'COMPANY' | 'INDIVIDUAL';
  firstName?: string;
  lastName?: string;
  street: string;
  postalCode: string;
  city: string;
  email: string;
  phone: string;
  website?: string;
  /** First 8 digits of its SIREN (its key is computed). */
  sirenStem?: string;
  activityCode?: string;
  services: string[];
  contacts: DemoContact[];
  favorite?: boolean;
  /** Day it was archived (with its projects). */
  archivedOn?: string;
}

/** Project (a sub-project has a parent and the client of its root). */
export interface DemoProject {
  key: string;
  label: string;
  client?: string;
  parent?: string;
  status?: string;
  categories?: string[];
  color?: string;
  start?: string;
  end?: string;
  /** People attached to it (its sub-projects take them too). */
  contributors?: string[];
  description?: string;
  favorite?: boolean;
  /** Day it was archived (with its sub-projects). */
  archivedOn?: string;
}

/** Dated step of a project. */
export interface DemoMilestone {
  key: string;
  project: string;
  label: string;
  due: string;
  description?: string;
}

/** Sprint of a root project. */
export interface DemoSprint {
  key: string;
  project: string;
  label: string;
  start: string;
  end: string;
  goal?: string;
}

/** Comment of a task, written on a day. */
export interface DemoComment {
  on: string;
  body: string;
}

/** Task of a project. */
export interface DemoTask {
  key: string;
  project: string;
  label: string;
  parent?: string;
  status: string;
  /** Day it was closed: done, or cancelled when its status is a cancelled one. */
  closedOn?: string;
  assignees?: string[];
  sprints?: string[];
  milestone?: string;
  start?: string;
  end?: string;
  deadline?: string;
  effort?: number;
  priority?: string;
  type?: string;
  categories?: string[];
  description?: string;
  comments?: DemoComment[];
  /** Tasks it depends on (they block it). */
  blockedBy?: string[];
  /** Archived once closed. */
  archived?: boolean;
}

/** Time spent, added by hand once over. */
export interface DemoTime {
  /** Project (none: a routine of no project). */
  project?: string;
  tasks?: string[];
  day: string;
  /** Start, HH:MM. */
  at: string;
  minutes: number;
  description: string;
  /** Spent on an occurrence of an event (of the project). */
  event?: { key: string; occurrence: string };
  /** Spent on a routine (during one of its moments that day). */
  routine?: string;
}

/** Time of the day of a routine: when it can be done. */
export interface DemoMoment {
  from: string;
  to: string;
  optional?: boolean;
}

/** Routine. */
export interface DemoRoutine {
  key: string;
  label: string;
  parent?: string;
  /** Its « quand » taken from its parent. */
  inheritsTiming?: boolean;
  start: string;
  rule: Recurrence;
  moments?: DemoMoment[];
  /** Cases instead of its rule and moments: on which days, at which times. */
  cases?: { rule: Recurrence; moments: DemoMoment[] }[];
  categories?: string[];
  assignees?: string[];
  requires?: string[];
  project?: string;
  place?: string;
  travelBefore?: number;
  travelAfter?: number;
  reminders?: { before?: number; at?: string; days?: number }[];
  description?: string;
  /** Days of its rule it does not take place (holidays). */
  skipped?: string[];
  /** Day it was archived (no tick from that day). */
  archivedOn?: string;
  /** Schedule its moments fall in (checked, not stored). */
  within?: string;
}

/** Hours of a case of a schedule: on some weekdays, every n weeks. */
export interface DemoScheduleCase {
  weekdays: number[];
  every?: number;
  ranges: [string, string][];
}

/** Schedule of the calendar (working hours, childcare…). */
export interface DemoSchedule {
  key: string;
  label: string;
  /** Kind of schedule (none: the default one). */
  kind?: string;
  start: string;
  cases: DemoScheduleCase[];
  /** Periods without slots (holidays). */
  off?: { from: string; to: string; reason: string }[];
  /** Days with other hours (a training day). */
  changed?: { day: string; reason: string; ranges: [string, string][] }[];
}

/** Event of the calendar, one-off or repeated. */
export interface DemoEvent {
  key: string;
  label: string;
  calendar: string;
  categories: string[];
  start: string;
  /** Last day (several days, all day). Optional. Default = its first day. */
  end?: string;
  /** Hours (none: all day). */
  from?: string;
  to?: string;
  rule?: Recurrence;
  /** Occurrences deleted (days of its rule). */
  skipped?: string[];
  /** An occurrence moved to another day and hours. */
  moved?: { occurrence: string; day: string; from: string; to: string; label: string };
  /** Called off by the other side: kept struck through. */
  calledOff?: boolean;
  /** Postponed to another day, same hours. */
  postponedTo?: string;
  location?: string;
  place?: string;
  travelBefore?: number;
  travelAfter?: number;
  project?: string;
  contributors?: string[];
  relations?: string[];
  tasks?: string[];
  reminders?: { before?: number; at?: string }[];
  description?: string;
  links?: { url: string; label: string }[];
}

/** Alarm. */
export interface DemoAlarm {
  label: string;
  type: 'REMINDER' | 'NOT_TRACKING' | 'TRACKING_DURATION';
  /** Repetition (none: once). */
  rule?: Recurrence;
  start: string | null;
  time: string | null;
  /** Rings after so long a running timer (`TRACKING_DURATION`). */
  minutes?: number;
  task?: string;
  project?: string;
  note?: string;
  enabled?: boolean;
}

/** Saved place, with its point. */
export interface DemoPlace {
  key: string;
  label: string;
  address: string;
  lat: number;
  lon: number;
}

/** Line of an accounting document: an item of the catalogue, its quantity, its price when it differs. */
export interface DemoLine {
  item: string;
  quantity: number;
  unitPrice?: number;
  description?: string;
}

/** Accounting document made in Ordo (made final on its day unless a draft). */
export interface DemoDocument {
  key: string;
  type: 'QUOTE' | 'INVOICE' | 'DEPOSIT_INVOICE' | 'CREDIT_NOTE';
  client: string;
  project: string;
  date: string;
  label: string;
  /** Lines (sections apart); a document made from another one takes its lines unless given. */
  lines?: (DemoLine | { section: string })[];
  /** Made from another document (a deposit, an invoice of a quote, a credit note of an invoice). */
  from?: string;
  /** A quote: the deposit asked; a deposit invoice: its share of the quote. */
  depositPercent?: number;
  /** A quote: the deposit asked, as an amount. */
  depositAmount?: number;
  /** A discount on the whole document, in percent. */
  discountPercent?: number;
  draft?: boolean;
  introduction?: string;
  conclusion?: string;
  billingSchedule?: string;
  dueDate?: string;
  /** Accepted (a quote): day, and its signed file. */
  accepted?: string;
  refused?: boolean;
  /** Payments (an invoice) or refunds (a credit note): day and share of what is due (1: all). */
  payments?: { on: string; share: number }[];
  reminders?: { on: string; note: string }[];
  /** Its time spent billed: the time of its project before its day. */
  billsTime?: boolean;
  /** Sent, how (a final document; none: by mail). */
  sentVia?: 'MAIL' | 'POST' | 'HAND';
  /** Recurring invoice made from it, from a day, every month. */
  recurringFrom?: string;
}

/** Document issued before Ordo, imported. */
export interface DemoImported {
  key: string;
  type: 'QUOTE' | 'INVOICE';
  number: string;
  date: string;
  dueDate?: string;
  /** Client of the workspace (none: a name only). */
  client?: string;
  clientName?: string;
  label: string;
  net: number;
  vat: number;
  settled: boolean;
  /** Paid in Ordo by a movement, on a day. */
  paidOn?: string;
}

/** Movement of the treasury. */
export interface DemoEntry {
  key?: string;
  account: string;
  status: 'ACTUAL' | 'FORECAST';
  date: string;
  label: string;
  amount: number;
  category: string;
  method?: string;
  counterparty?: string;
  client?: string;
  project?: string;
  /** A monthly forecast realized on each of its past days (every n months). */
  monthly?: number;
  /** Linked to an earlier movement (an advance and its refund). */
  linkedTo?: string;
  /** Split in lines (of its category): an amount (signed as the movement) or a percent, for a member, a relation, a context. */
  lines?: DemoEntryLine[];
}

/** Line of a split movement. */
export interface DemoEntryLine {
  label?: string;
  value: number;
  percent?: boolean;
  member?: string;
  relation?: string;
  context?: string;
  /** A loan to a relation, or its repayment. */
  loan?: boolean;
  /** Documents of the library supporting it (keys given by the loader of the workspace). */
  documents?: string[];
}

/** Settings of a treasury: accounts, categories (one tree, under a parent), payment methods, counterparties. */
export interface DemoTreasury {
  accounts: { key: string; label: string; opening: number; openedOn: string }[];
  categories: { label: string; parent?: string }[];
  methods: { label: string; incoming: boolean; outgoing: boolean }[];
  counterparties: string[];
}

/** Context of spending (an éphéméride kind of the treasury) and its periods. */
export interface DemoContext {
  key: string;
  label: string;
  color: string;
  periods: { from: string; to: string; label: string }[];
}

/** Budget of a month (repeated), for a category, maybe a member, a relation or a context. */
export interface DemoBudget {
  category: string;
  /** Money in expected (its amount stored positive); money out allowed when omitted (stored negative). */
  direction?: 'IN' | 'OUT';
  /** Size of the amount, positive. */
  amount: number;
  /** First month: the month of this day. */
  from: string;
  /** Every n months (none: that month only). */
  repeatEvery: number | null;
  member?: string;
  relation?: string;
  context?: string;
}

/** Label with a color (priority, type, task category, project status or category). */
export interface DemoLabel {
  label: string;
  color: string;
}

/** Lists of labels of a workspace: task statuses (with their category), priorities, types, task categories, project statuses and project categories. */
export interface DemoLabels {
  statuses: (DemoLabel & { category: 'TODO' | 'IN_PROGRESS' | 'DONE' | 'CANCELLED' })[];
  priorities: DemoLabel[];
  types: DemoLabel[];
  taskCategories: DemoLabel[];
  projectStatuses: DemoLabel[];
  projectCategories: DemoLabel[];
}

/** A workspace of the story. */
export interface DemoWorkspace {
  labels: DemoLabels;
  people: DemoPerson[];
  places: DemoPlace[];
  projects: DemoProject[];
  milestones: DemoMilestone[];
  sprints: DemoSprint[];
  tasks: DemoTask[];
  times: DemoTime[];
  schedules: DemoSchedule[];
  events: DemoEvent[];
  routines: DemoRoutine[];
  alarms: DemoAlarm[];
  /** Relations (PRO) or close ones (PERSO), by key. */
  relations: { key: string; name: string; note: string }[];
  /** Settings and movements of the treasury. */
  treasury: DemoTreasury;
  entries: DemoEntry[];
  contexts: DemoContext[];
  budgets: DemoBudget[];
}

/** The professional workspace: a small web agency. */
export interface DemoPro extends DemoWorkspace {
  clients: DemoClient[];
  documents: DemoDocument[];
  imported: DemoImported[];
}

/** The personal workspace: a household. */
export type DemoPerso = DemoWorkspace;
