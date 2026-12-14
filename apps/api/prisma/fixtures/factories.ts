import { CATEGORY_USAGE_FIELDS, categoryKey, type CategoryUsage, chartConfigSchema, emptyTableFilter, formatOptionalDay, type AlarmInput, type CalendarEventInput, type RoutineInput, type WorkScheduleInput, wholeDaysCase } from '@ordo/shared';
import type { z } from 'zod';
import { Factory } from 'fishery';
import { randomUUID } from 'node:crypto';
import { prisma, unscopedPrisma } from '../../src/db';
import { BY_POSITION } from '../../src/services/core/ordering';
import { createCalendarEvent, type EventExceptionWritten } from '../../src/services/calendar/calendar-events';
import { createCategory, updateCategory } from '../../src/services/categories/categories';
import { createWorkSchedule } from '../../src/services/calendar/work-schedules';
import { createProject } from '../../src/services/projects/projects';
import { createUnit } from '../../src/services/shopping/shopping';
import { createOrder } from '../../src/services/shopping/orders';
import { attachEntry } from '../../src/services/shopping/entry-links';
import { createRoutine } from '../../src/services/routines/routines';
import { createAlarm } from '../../src/services/tasks/alarms';
import { createTask, type TaskInput } from '../../src/services/tasks/tasks';
import { createTimeEntry, type TimeEntryInput } from '../../src/services/tasks/time-entries';
import { createWorkspace } from '../../src/services/workspaces/workspaces';
import { parisToday } from '../../src/today';
import { createAccount } from '../../src/services/account/account';
import { createEntry as saveEntry } from '../../src/services/treasury/treasury';
import { toJson } from '../../src/services/core/json';
import type { Alarm, CalendarEvent, Project, Routine, Task, TimeEntry, WorkSchedule, Workspace } from '../../src/generated/prisma/client';
import type { WorkspaceKind } from '../../src/generated/prisma/enums';
import { rule } from './scenario';

// The bricks the fixtures and the integration tests create their data with: each goes through its service (its checks,
// its rules), with plain defaults the caller overrides.

export { parisAt, relativeDay, rule } from './scenario';

/**
 * Chart configuration from the defaults.
 * @param {Partial<z.input<typeof chartConfigSchema>>} config Changes (defaults filled by the schema).
 * @returns {Prisma.InputJsonValue} Stored configuration.
 */
// eslint-disable-next-line no-restricted-syntax -- the helpers themselves.
export const chart = (config: Partial<z.input<typeof chartConfigSchema>>) => toJson(chartConfigSchema.parse({ filter: emptyTableFilter(), ...config }));

/**
 * Creates a movement; a split one has its categories on its lines only.
 * @param {Parameters<typeof saveEntry>[0]} input Movement.
 * @returns {ReturnType<typeof saveEntry>} Movement.
 */
// eslint-disable-next-line no-restricted-syntax -- the helpers themselves.
export const createEntry = (input: Parameters<typeof saveEntry>[0]) => saveEntry(input.lines?.length ? { ...input, categoryIds: [] } : input);

/** Fields of a movement the fixtures leave empty (no value date, client, counterparty, project, note, repetition, links). */
// eslint-disable-next-line no-restricted-syntax -- the helpers themselves.
export const EMPTY_ENTRY = {
  valueDate: null,
  clientId: null,
  counterpartyId: null,
  projectId: null,
  note: null,
  recurrence: null,
  allocations: [],
  linkedEntryIds: [],
  libraryDocumentIds: [],
  projectResourceIds: [],
};

/** Fields of a product or a shopping item the fixtures leave empty unless given. */
// eslint-disable-next-line no-restricted-syntax -- the helpers themselves.
export const EMPTY_ARTICLE = { url: null, note: null, quantity: null, unit: null, unitPrice: null };

/**
 * Order of every item of a shopping list, placed on the day of the treasury entry paying it, at a store, attached to
 * the entry (its split by person added).
 * @param {string} shoppingListId Shopping list.
 * @param {string} entryId Entry.
 * @param {string | null} [storeId] Store. Optional. Default = none.
 * @returns {Promise<void>}
 */
export async function paidOrder(shoppingListId: string, entryId: string, storeId: string | null = null): Promise<void> {
  const entry = await prisma.treasuryEntry.findUniqueOrThrow({ where: { id: entryId }, select: { date: true } });
  const items = await prisma.shoppingItem.findMany({ where: { shoppingListId }, select: { id: true } });
  const order = await createOrder(shoppingListId, { storeId, date: formatOptionalDay(entry.date) ?? '', number: null, url: null, itemIds: items.map((item) => item.id) });
  await attachEntry({ orderId: order.id }, entryId);
}

/**
 * An article of the fixtures given to a list as an item: its quantity is the quantity typed by hand (`typedQuantity`).
 * @param {T} input Article (its quantity: that of a product).
 * @returns {Omit<T, 'quantity'> & { typedQuantity: number | null }} Item.
 */
export function asItem<T extends { quantity?: number | null }>(input: T): Omit<T, 'quantity'> & { typedQuantity: number | null } {
  const { quantity, ...rest } = input;
  return { ...rest, typedQuantity: quantity ?? null };
}

/**
 * Unit of quantity of the fixtures, by its label: that of the workspace of the same name (case aside), else created
 * (`createUnit`).
 * @param {string | null | undefined} label Label (none: no unit).
 * @returns {Promise<string | null>} Unit id.
 */
export async function unitIdOf(label: string | null | undefined): Promise<string | null> {
  if (!label) return null;
  const found = await prisma.shoppingUnit.findFirst({ where: { label: { equals: label, mode: 'insensitive' } }, select: { id: true } });
  return found?.id ?? (await createUnit({ label })).id;
}

/**
 * An input of the fixtures written with the label of its unit (`unit`), as the services take it: its unit id.
 * @template {{ unit?: string | null }} T
 * @param {T} input Input.
 * @returns {Promise<Omit<T, 'unit'> & { unitId: string | null }>} Input.
 */
export async function withUnitId<T extends { unit?: string | null }>(input: T): Promise<Omit<T, 'unit'> & { unitId: string | null }> {
  const { unit, ...rest } = input;
  return { ...rest, unitId: await unitIdOf(unit) };
}

/** Project created by the service (`createProject`): a root project without client nor dates, unless given. */
export const projectFactory = Factory.define<Parameters<typeof createProject>[0], object, Project>(({ sequence, onCreate }) => {
  onCreate((input) => createProject(input));
  return { label: `Projet ${sequence}` };
});

/** Task created by the service (`createTask`: its checks, the contributors of its project, its inheritance): to do, without project, unless given. */
export const taskFactory = Factory.define<TaskInput & { label: string }, object, Task>(({ sequence, onCreate }) => {
  onCreate((input) => createTask(input));
  return { label: `Tâche ${sequence}` };
});

/** Time spent, added by hand by the service (`createTimeEntry`: over by now, in the tree of its project): an hour this morning at 09:00, unless given. */
export const timeEntryFactory = Factory.define<TimeEntryInput & { startedAt: Date; duration: number }, object, TimeEntry>(({ onCreate }) => {
  onCreate((input) => createTimeEntry(input));
  return { startedAt: new Date(Date.now() - 3_600_000), duration: 3600, description: null };
});

/** Schedule of the calendar created by the service (`createWorkSchedule`): working hours every weekday 09:00–17:00 from today, unless given. */
export const workScheduleFactory = Factory.define<WorkScheduleInput, object, WorkSchedule>(({ sequence, onCreate }) => {
  onCreate((input) => createWorkSchedule(input));
  return {
    label: `Créneau ${sequence}`,
    startDate: parisToday(),
    endDate: null,
    cases: [{ start: null, rule: rule({ weekdays: [1, 2, 3, 4, 5] }), times: { allDay: false, ranges: [{ start: '09:00', end: '17:00' }] } }],
    exceptions: [],
  };
});

/**
 * One-off event created by the service (`createCalendarEvent`: its checks, its calendar, the first one of the workspace
 * when none is given): today 10:00–11:00, without place nor reminder, unless given. A series takes its exceptions
 * written from its list (`written`, transient), as the panel saves them.
 */
export const calendarEventFactory = Factory.define<CalendarEventInput, { written?: readonly EventExceptionWritten[] }, CalendarEvent>(({ sequence, onCreate, transientParams }) => {
  onCreate((input) => createCalendarEvent(input, transientParams.written ?? []));
  const today = parisToday();
  return {
    label: `Rendez-vous ${sequence}`,
    description: null,
    location: null,
    links: [],
    allDay: false,
    startDate: today,
    startTime: '10:00',
    endDate: today,
    endTime: '11:00',
    recurrence: null,
    reminders: [],
    projectId: null,
    calendarId: null,
    contributorIds: [],
    categoryIds: [],
    taskIds: [],
  };
});

/**
 * Routine created by the service (`createRoutine`: its checks, its inheritance, its exceptions): every day from today,
 * without times of the day, unless given.
 */
export const routineFactory = Factory.define<RoutineInput, object, Routine>(({ sequence, onCreate }) => {
  onCreate((input) => createRoutine(input));
  return {
    label: `Routine ${sequence}`,
    description: null,
    categoryIds: [],
    parentId: null,
    startDate: parisToday(),
    recurrence: rule({ frequency: 'DAILY' }),
    projectId: null,
    assigneeIds: [],
    requiredIds: [],
    relatedIds: [],
    links: [],
    deadTimes: [],
  };
});

/** Alarm created by the service (`createAlarm`): a reminder once, today at 09:00, unless given. */
export const alarmFactory = Factory.define<AlarmInput, object, Alarm>(({ sequence, onCreate }) => {
  onCreate((input) => createAlarm(input));
  return {
    label: `Alarme ${sequence}`,
    note: null,
    type: 'REMINDER',
    startDate: parisToday(),
    time: '09:00',
    minutes: null,
    projectId: null,
    taskId: null,
    enabled: true,
  };
});

/**
 * Account of the app, the one that administers it (made by `npm run user:create`), read only: never changed by the
 * fixtures; null when there is none.
 * @returns {Promise<{ id: string, username: string } | null>} Account.
 */
export const firstAccount = () => unscopedPrisma.user.findFirst({ orderBy: { createdAt: 'asc' }, select: { id: true, username: true } });

/**
 * Account of the app (`firstAccount`), or, on a database without any (the CI), one created once by the service of the
 * accounts (`createAccount`), with a random password: like any account, it gets a contributor profile (« Moi ») in every
 * workspace that exists already.
 * @returns {Promise<{ id: string, username: string }>} Account.
 */
export async function appAccount(): Promise<{ id: string; username: string }> {
  return (
    (await firstAccount()) ??
    createAccount({ username: 'atelier', email: 'contact@atelier-demo.fr', password: randomUUID() })
  );
}

/**
 * First workspace of a kind (in the order of the switcher), created by the service when there is none: the workspaces
 * the fixtures fill, for the seed and the integration tests alike.
 * @param {WorkspaceKind} kind Kind.
 * @param {string} label Label of the one created.
 * @returns {Promise<Workspace>} Workspace.
 */
export const workspaceOf = async (kind: WorkspaceKind, label: string): Promise<Workspace> =>
  (await unscopedPrisma.workspace.findFirst({ where: { kind }, orderBy: BY_POSITION })) ?? (await createWorkspace({ label, kind }));

/**
 * Category of the demo for a usage, by its service: the category of that label (`categoryKey`) under that parent made usable for it
 * when it exists (a category shared by several features, « Santé » for the events and the routines), else a new one
 * usable for it.
 * @param {CategoryUsage} usage Usage.
 * @param {string} label Label.
 * @param {string | null} color Color (none: the one of its parent).
 * @param {string | null} [parentId] Parent. Optional. Default = top level.
 * @returns {Promise<string>} Category id.
 */
export async function demoCategory(usage: CategoryUsage, label: string, color: string | null, parentId: string | null = null): Promise<string> {
  const field = CATEGORY_USAGE_FIELDS[usage];
  // eslint-disable-next-line no-restricted-syntax -- the helper itself.
  const same = (await prisma.category.findMany({ where: { parentId } })).find((category) => categoryKey(category.label) === categoryKey(label));
  if (same) {
    if (!same[field]) await updateCategory(same.id, { [field]: true });
    return same.id;
  }
  return (await createCategory({ label, color, parentId, [field]: true })).id;
}

/**
 * Maker of treasury categories (with sub-categories), and their ids by label.
 * @returns {{ ids: Map<string, string>, category: Function }} Ids, and `category(label, parent?)` that makes one.
 */
export function treasuryCategoryMaker() {
  const ids = new Map<string, string>();
  /**
   * Makes a treasury category, under a parent already made.
   * @param {string} label Label.
   * @param {string} [parent] Label of the parent. Optional. Default = top level.
   * @returns {Promise<void>}
   */
  const category = async (label: string, parent?: string): Promise<void> => {
    ids.set(label, await demoCategory('TREASURY', label, null, parent ? (ids.get(parent) ?? null) : null));
  };
  return { ids, category };
}

/**
 * The categories of the workspace usable for the treasury, found by label.
 * @returns {Promise<(label: string) => string[]>} The category of a label, as a set (empty when unknown).
 */
export async function treasuryCategoryIds(): Promise<(label: string) => string[]> {
  // eslint-disable-next-line no-restricted-syntax -- the helper itself.
  const categories = await prisma.category.findMany({ where: { forTreasury: true }, select: { id: true, label: true } });
  return (label) => categories.filter((item) => item.label === label).map((item) => item.id);
}

/**
 * Makes an agenda category (`demoCategory`).
 * @param {string} label Label.
 * @param {string} color Color.
 * @param {string | null} [parentId] Parent. Optional. Default = top level.
 * @returns {Promise<string>} Category id.
 */
export const calendarCategory = (label: string, color: string, parentId: string | null = null): Promise<string> => demoCategory('EVENTS', label, color, parentId);

/**
 * Period of a context of the treasury: a whole-day éphéméride of its kind, every day from the first to the
 * last.
 * @param {string} contextId Context.
 * @param {string} startDate First day.
 * @param {string} endDate Last day.
 * @param {string} label Label of the éphéméride.
 * @returns {Promise<void>}
 */
export async function contextPeriod(contextId: string, startDate: string, endDate: string, label: string): Promise<void> {
  const { scheduleTypeId } = await prisma.treasuryContext.findUniqueOrThrow({ where: { id: contextId }, select: { scheduleTypeId: true } });
  await workScheduleFactory.create({ label, startDate, endDate, cases: [wholeDaysCase()], exceptions: [], typeId: scheduleTypeId, ephemeris: true });
}
