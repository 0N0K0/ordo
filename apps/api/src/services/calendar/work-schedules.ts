import { isDeepStrictEqual } from 'node:util';
import {
  birthdayLookSchema,
  DEFAULT_SCHEDULE_KIND_LABEL,
  defaultScheduleKindSchema,
  formatDay,
  formatOptionalDay,
  normalizedReminders,
  parseDay,
  parseOptionalDay,
  readScheduleDisplay,
  readScheduleCases,
  newScheduleLimitBreak,
  readScheduleExceptions,
  scheduleSubscriptionLookSchema,
  scheduleTypeSchema,
  workScheduleSchema,
  rangeDaysInRule,
  type BirthdayLookInput,
  type DefaultScheduleKindInput,
  type ScheduleDisplay,
  type ScheduleSubscriptionLook,
  type ScheduleTypeInput,
  type WorkScheduleInput,
  type WorkScheduleRule,
  foreignSlotKind,
  scheduleTypeContextError,
  UNTYPED_EPHEMERIS_LABEL,
  prunedScheduleExceptions,
  moreRuleOverlaps,
} from '@ordo/shared';
import { BY_POSITION } from '../core/ordering';
import { createLabelService } from '../core/labels';
import { assertExists, deleteOrNotFound, findOrNotFound } from '../core/lookup';
import { assertActive, findActive, refuseArchived, refuseForeignArchived } from '../core/archive';
import { prisma, unscopedPrisma } from '../../db';
import type { Prisma, ScheduleType, WorkSchedule } from '../../generated/prisma/client';
import { clientError, fieldError, isUniqueConflict, notFound, orNotFound, parseInput } from '../../graphql/errors';
import { assertKindContextsKept, syncKindContexts } from '../treasury/treasury-contexts';
import { currentWorkspaceId } from '../../workspace-context';
import { currentWorkspaceFields } from '../workspaces/current-workspace';
import type { z } from 'zod';
import { toJson } from '../core/json';
import { checkedPatch } from '../core/patch';
import { assertRhythmsOnly, RULE_WITH_EXCEPTIONS_REFUSAL } from '../core/repetition';
import { NOTHING_AFTER, type AfterSave } from '../core/occurrence-rows';

/**
 * Schedule as the shared functions read it: its cases and exceptions, or, saved before cases, its former slots
 * and pauses converted (invalid stored items left out), archived or of an archived kind (its kind read with it: the
 * slot conditions do not count it).
 * @param {WorkSchedule & { type?: { archivedAt: Date | null } | null }} schedule Stored schedule (with its kind's archiving, optional).
 * @returns {WorkScheduleRule} Rule.
 */
export function scheduleRule(schedule: WorkSchedule & { type?: { archivedAt: Date | null } | null }): WorkScheduleRule {
  const startDate = formatDay(schedule.startDate);
  return {
    id: schedule.id,
    label: schedule.label,
    startDate,
    endDate: formatOptionalDay(schedule.endDate),
    // Cases of the former forms converted (their rhythms count from the start of the period).
    cases: readScheduleCases(schedule.cases, startDate),
    exceptions: readScheduleExceptions(schedule.exceptions),
    typeId: schedule.typeId,
    ephemeris: schedule.ephemeris,
    unavailable: schedule.unavailable,
    archived: schedule.archivedAt !== null,
    kindArchived: Boolean(schedule.type?.archivedAt),
  };
}

/**
 * Schedule sent, checked (`workScheduleSchema`), the days of the hours of its cases (and of those of its exceptions)
 * kept to those their rule offers (`rangeDaysInRule`: none left, every day), never refused, then checked again as it
 * is saved (hours that come to overlap once every day: « Des horaires se chevauchent. »).
 * @param {WorkScheduleInput} input Schedule.
 * @returns {ReturnType<typeof parseInput<typeof workScheduleSchema>>} Schedule.
 */
function savedSchedule(input: WorkScheduleInput) {
  const schedule = parseInput(workScheduleSchema, input);
  return parseInput(workScheduleSchema, { ...schedule, cases: schedule.cases.map(rangeDaysInRule), exceptions: schedule.exceptions.map((exception) => ({ ...exception, cases: exception.cases.map(rangeDaysInRule) })) });
}

/**
 * What the slots of a schedule are read from (its period, cases and exceptions, kind, nature, « Indisponible »), as
 * plain data: its label and reminders left out.
 * @param {WorkScheduleRule} rule Rule.
 * @returns {object} Slots read.
 */
const slotsRead = ({ startDate, endDate, cases, exceptions, typeId, ephemeris, unavailable }: WorkScheduleRule): object =>
  // Keys left undefined are not stored: dropped as JSON drops them.
  JSON.parse(JSON.stringify({ startDate, endDate, cases, exceptions, typeId: typeId ?? null, ephemeris: Boolean(ephemeris), unavailable: Boolean(unavailable) })) as object;

/**
 * Whether a change of a schedule leaves its slots as they are (its label or its reminders changed): the occurrences of
 * the routines following schedules then stay as they are, whatever the order of the keys of its stored JSON.
 * @param {WorkScheduleRule} before Rule as stored (`scheduleRule`).
 * @param {WorkScheduleRule} after Rule once saved.
 * @returns {boolean} Same slots.
 */
export const sameScheduleSlots = (before: WorkScheduleRule, after: WorkScheduleRule): boolean => isDeepStrictEqual(slotsRead(before), slotsRead(after));

/**
 * Whether the data a change of a schedule writes leave its slots as they are (`sameScheduleSlots`), both read as a
 * stored schedule is read (`scheduleRule`: its cases and exceptions as saved, pruned, in their stored form).
 * @param {WorkSchedule} current Schedule as stored.
 * @param {object} data Data written (`scheduleData`).
 * @returns {boolean} Same slots.
 */
export const keepsScheduleSlots = (current: WorkSchedule, data: object): boolean => sameScheduleSlots(scheduleRule(current), scheduleRule({ ...current, ...data } as WorkSchedule));

/**
 * Rule a schedule would have once saved with an input (checked as on saving), to compare the occurrences of the
 * routines before and after a change of it.
 * @param {string} id Schedule (any id for a new one).
 * @param {WorkScheduleInput} input Schedule.
 * @param {{ ephemeris: boolean, unavailable: boolean }} flags An éphéméride, « Indisponible » (those of its kind, `scheduleData`).
 * @returns {WorkScheduleRule} Rule.
 */
function scheduleRuleOf(id: string, input: WorkScheduleInput, { ephemeris, unavailable }: { ephemeris: boolean; unavailable: boolean }): WorkScheduleRule {
  const schedule = savedSchedule(input);
  return {
    id,
    label: schedule.label,
    startDate: schedule.startDate,
    endDate: schedule.endDate ?? null,
    cases: schedule.cases,
    exceptions: schedule.exceptions,
    typeId: schedule.typeId ?? null,
    ephemeris,
    unavailable,
  };
}

/**
 * Prisma data of a schedule, exceptions by date; the former format is emptied (cases replace it). A kind archived
 * is refused unless it is the current one. With a kind, it is of the nature of its kind (créneau or éphéméride) and
 * « Indisponible » as its kind is; without one, as asked.
 * Rules of its cases kept within the limits of their durations (`newLimitBreak`: one saved before that breaks them stays).
 * @param {WorkScheduleInput} input Schedule.
 * @param {string | null} [currentTypeId] Kind of the schedule changed. Optional.
 * @param {WorkSchedule | null} [current] Schedule changed, as saved. Optional.
 * @returns {Promise<object>} Data.
 */
async function scheduleData(input: WorkScheduleInput, currentTypeId: string | null = null, current: WorkSchedule | null = null) {
  // A page opened before the exceptions took their common shape sends periods (`from`): refused rather than lost.
  if ((input.exceptions as readonly object[] | undefined)?.some((item) => item && typeof item === 'object' && 'from' in item)) throw clientError('BAD_USER_INPUT', RULE_WITH_EXCEPTIONS_REFUSAL);
  const schedule = savedSchedule(input);
  assertRhythmsOnly([...schedule.cases, ...schedule.exceptions.flatMap((item) => item.cases)].map((item) => item.rule));
  const was = current && scheduleRule(current);
  const before = was ? [...was.cases, ...was.exceptions.flatMap((item) => item.cases)] : [];
  const broken = newScheduleLimitBreak([...schedule.cases, ...schedule.exceptions.flatMap((item) => item.cases)], before);
  if (broken) throw fieldError('cases', broken.message);
  // Its kind kept: its nature and « Indisponible » are those it took from it (its kind changes keep them in step).
  const keptKind = current !== null && schedule.typeId !== undefined && (schedule.typeId ?? null) === currentTypeId;
  if (!keptKind) await assertActive(prisma.scheduleType, schedule.typeId, 'Type de créneau', { keep: currentTypeId, field: 'typeId' });
  const type = !schedule.typeId ? null : keptKind ? { ephemeris: current.ephemeris, unavailable: current.unavailable } : await prisma.scheduleType.findUnique({ where: { id: schedule.typeId }, select: { ephemeris: true, unavailable: true } });
  return {
    typeId: schedule.typeId ?? null,
    ephemeris: type ? type.ephemeris : schedule.ephemeris,
    unavailable: type ? type.unavailable : schedule.unavailable,
    label: schedule.label,
    startDate: parseDay(schedule.startDate),
    endDate: parseOptionalDay(schedule.endDate),
    cases: toJson(schedule.cases),
    // A day « supprimée » that no longer has slots without it is dropped.
    exceptions: toJson(prunedScheduleExceptions({ id: '', label: schedule.label, startDate: schedule.startDate, endDate: schedule.endDate ?? null, cases: schedule.cases, exceptions: schedule.exceptions })),
    // Omitted: left unchanged (a change of its hours from the calendar).
    ...(schedule.reminders && { reminders: toJson(normalizedReminders(schedule.reminders)) }),
  };
}

/**
 * Before a change of the schedules is saved, once checked: what it does to the routines (their occurrences it makes
 * disappear, `settleScheduleChange`), given the schedules of the workspace as it leaves them.
 */
export type ScheduleChangeSettler = (change: (own: WorkScheduleRule[]) => WorkScheduleRule[]) => Promise<AfterSave>;

/** No settling (internal changes). */
const NO_SETTLER: ScheduleChangeSettler = async () => NOTHING_AFTER;

/**
 * Creates a schedule.
 * @param {WorkScheduleInput} input Schedule.
 * @param {ScheduleChangeSettler} [settle] Run once checked, before it is saved. Optional. Default = none.
 * @param {string | null} [copyOf] Schedule it copies (its rules out of limits kept). Optional. Default = none.
 * @returns {Promise<WorkSchedule>} Schedule.
 */
export async function createWorkSchedule(input: WorkScheduleInput, settle: ScheduleChangeSettler = NO_SETTLER, copyOf: string | null = null): Promise<WorkSchedule> {
  // A copy keeps the rules of its schedule, even out of the limits of their durations.
  const source = copyOf ? await findOrNotFound(prisma.workSchedule, copyOf, 'Créneau de travail') : null;
  const data = await scheduleData(input, null, source);
  const rule = scheduleRuleOf('new', input, data);
  assertNoMoreOverlaps(null, rule);
  const after = await settle((own) => [...own, rule]);
  const created = await prisma.workSchedule.create({ data });
  await after();
  return created;
}

/**
 * Refuses a schedule saved with hours overlapping over its whole period more than it had (`moreRuleOverlaps`): two
 * cases, a case and an exception, a night over the next day.
 * @param {WorkScheduleRule | null} before Schedule as stored; none: a new one.
 * @param {WorkScheduleRule} after Schedule saved.
 * @returns {void}
 * @throws {GraphQLError} « Des horaires se chevauchent. »
 */
function assertNoMoreOverlaps(before: WorkScheduleRule | null, after: WorkScheduleRule): void {
  if (moreRuleOverlaps(before, after)) throw clientError('BAD_USER_INPUT', 'Des horaires se chevauchent.');
}

/**
 * Changes a schedule: the fields given over those it has (a field left undefined stays as stored: a patch), checked as
 * the whole schedule; only the columns that change are written.
 * @param {string} id Schedule id.
 * @param {Partial<WorkScheduleInput>} changes Fields given (all of them: the whole schedule).
 * @param {ScheduleChangeSettler} [settle] Run once checked, before it is saved. Optional. Default = none.
 * @returns {Promise<WorkSchedule>} Schedule.
 */
export async function updateWorkSchedule(id: string, changes: Partial<WorkScheduleInput>, settle: ScheduleChangeSettler = NO_SETTLER): Promise<WorkSchedule> {
  const current = await findActive(prisma.workSchedule, id, 'Créneau de travail');
  const stored = scheduleRule(current);
  const input: WorkScheduleInput = {
    label: current.label,
    startDate: stored.startDate,
    endDate: stored.endDate,
    cases: [...stored.cases],
    exceptions: [...stored.exceptions] as WorkScheduleInput['exceptions'],
    typeId: current.typeId,
    ephemeris: current.ephemeris,
    unavailable: current.unavailable,
    ...(Object.fromEntries(Object.entries(changes).filter(([, value]) => value !== undefined)) as Partial<WorkScheduleInput>),
  };
  const data = await scheduleData(input, current.typeId, current);
  const next = scheduleRuleOf(id, input, data);
  assertNoMoreOverlaps(stored, next);
  // Its slots unchanged (its label, its reminders): the occurrences of the routines stay as they are, nothing to check.
  const after = keepsScheduleSlots(current, data)
    ? NOTHING_AFTER
    : await settle((own) =>
        // Its kind kept: archived as it is; another one: not archived (checked).
        own.map((rule) => (rule.id === id ? { ...next, kindArchived: Boolean(rule.kindArchived && rule.typeId === next.typeId) } : rule)),
      );
  // The columns that change only (its label alone: its label).
  const written = Object.fromEntries(Object.entries(data).filter(([key, value]) => !isDeepStrictEqual(value, current[key as keyof WorkSchedule])));
  const updated = Object.keys(written).length ? await prisma.workSchedule.update({ where: { id }, data: written }) : current;
  await after();
  return updated;
}

/**
 * Deletes a schedule.
 * @param {string} id Schedule id.
 * @param {ScheduleChangeSettler} [settle] Run once found, before it is deleted. Optional. Default = none.
 * @returns {Promise<void>}
 */
export async function deleteWorkSchedule(id: string, settle: ScheduleChangeSettler = NO_SETTLER): Promise<void> {
  await assertExists(prisma.workSchedule, id, 'Créneau de travail');
  const after = await settle((own) => own.filter((rule) => rule.id !== id));
  await deleteOrNotFound(prisma.workSchedule, id, 'Créneau de travail');
  await after();
}

/**
 * Turns a schedule into an éphéméride or back into a créneau: its id stays (the slot conditions naming it keep
 * it). A schedule of a kind of the other nature leaves its kind (a whole kind is one or the other). Refused once
 * archived; the occurrences of routines it makes disappear are asked first through `settle`.
 * @param {string} id Schedule.
 * @param {boolean} ephemeris Éphéméride (or créneau).
 * @param {ScheduleChangeSettler} [settle] Run once checked, before it is saved. Optional. Default = none.
 * @returns {Promise<void>}
 */
export async function setWorkScheduleEphemeris(id: string, ephemeris: boolean, settle: ScheduleChangeSettler = NO_SETTLER): Promise<void> {
  const current = await orNotFound(
    prisma.workSchedule.findUnique({ where: { id }, select: { archivedAt: true, ephemeris: true, type: { select: { ephemeris: true } } } }),
    'Créneau de travail',
  );
  refuseArchived(current);
  if (current.ephemeris === ephemeris) return;
  const leavesKind = Boolean(current.type && current.type.ephemeris !== ephemeris);
  const after = await settle((own) => own.map((rule) => (rule.id === id ? { ...rule, ephemeris, ...(leavesKind ? { typeId: null, kindArchived: false } : {}) } : rule)));
  await prisma.workSchedule.update({ where: { id }, data: { ephemeris, ...(leavesKind ? { typeId: null } : {}) } });
  await after();
}

/**
 * Turns a whole kind into a kind of éphémérides or back into a kind of créneaux, its schedules with it: ids
 * stay (the slot conditions naming it or them keep them). Refused once archived, and for a context of the budget back
 * into créneaux; the occurrences of routines it makes disappear are asked first through `settle`.
 * @param {string} id Kind.
 * @param {boolean} ephemeris Éphémérides (or créneaux).
 * @param {ScheduleChangeSettler} [settle] Run once checked, before it is saved. Optional. Default = none.
 * @returns {Promise<void>}
 */
export async function setScheduleTypeEphemeris(id: string, ephemeris: boolean, settle: ScheduleChangeSettler = NO_SETTLER): Promise<void> {
  const current = await orNotFound(prisma.scheduleType.findUnique({ where: { id }, select: { archivedAt: true, ephemeris: true, budgetContext: true } }), 'Type de créneau');
  refuseArchived(current);
  if (current.ephemeris === ephemeris) return;
  if (current.budgetContext) throw clientError('BAD_USER_INPUT', 'Ce type sert de contexte au budget : retirez d’abord « Sert de contexte au budget ».');
  const after = await settle((own) => own.map((rule) => (rule.typeId === id ? { ...rule, ephemeris } : rule)));
  await prisma.$transaction([prisma.scheduleType.update({ where: { id }, data: { ephemeris } }), prisma.workSchedule.updateMany({ where: { typeId: id }, data: { ephemeris } })]);
  await after();
}

/** Kinds of time slots (label, color and display, checked here); the schedules of a deleted one stay, without kind. */
const baseScheduleTypes = createLabelService<ScheduleType>('scheduleType', { notFound: 'Type de créneau', conflict: 'Un type porte déjà ce libellé.' }, { schema: scheduleTypeSchema });

/**
 * Budget fields of a kind as it would be saved, checked (`scheduleTypeContextError`).
 * @param {{ ephemeris: boolean, budgetContext: boolean, sharedContext: boolean }} type Kind.
 * @returns {void}
 */
function checkKindContext(type: { ephemeris: boolean; budgetContext: boolean; sharedContext: boolean }): void {
  const error = scheduleTypeContextError(type);
  if (error) throw fieldError(error.field, error.message);
}

/**
 * Kinds of time slots: the label service, the nature fixed at the creation (a conversion changes it,
 * `setScheduleTypeEphemeris`), the budget fields checked, and the treasury contexts it is kept with it (one per
 * workspace where it is one, `syncKindContexts`; those it would remove refused while they have lines or budgets).
 */
export const scheduleTypes: typeof baseScheduleTypes = {
  ...baseScheduleTypes,
  /**
   * Creates a kind, and its context when it is one.
   * @param {object} input Kind.
   * @returns {Promise<ScheduleType>} Kind.
   */
  async create(input: object) {
    // Fields left out (null from GraphQL) take their default.
    const data = parseInput(scheduleTypeSchema, Object.fromEntries(Object.entries(input).filter(([, value]) => value !== null)));
    checkKindContext(data);
    const type = await baseScheduleTypes.create(data);
    await syncKindContexts(type.id);
    return type;
  },
  /**
   * Changes a kind (not its nature), its schedules with its « Indisponible », and its contexts.
   * @param {string} id Kind.
   * @param {object} input Changed fields.
   * @returns {Promise<ScheduleType>} Kind.
   */
  update: (id: string, input: object) => updateScheduleType(id, input),
};

/**
 * Changes a kind (not its nature: a conversion changes it), and its contexts. Its « Indisponible » changed, its
 * schedules take it; the occurrences of routines that makes disappear are asked first through `settle`.
 * @param {string} id Kind.
 * @param {object} input Changed fields.
 * @param {ScheduleChangeSettler} [settle] Run once checked, before it is saved. Optional. Default = none.
 * @returns {Promise<ScheduleType>} Kind.
 */
export async function updateScheduleType(id: string, input: object, settle: ScheduleChangeSettler = NO_SETTLER): Promise<ScheduleType> {
  const current = await orNotFound(
    prisma.scheduleType.findUnique({ where: { id }, select: { ephemeris: true, unavailable: true, budgetContext: true, sharedContext: true } }),
    'Type de créneau',
  );
  const { ephemeris: _nature, ...changes } = input as { ephemeris?: unknown };
  const patch = changes as { budgetContext?: boolean | null; sharedContext?: boolean | null; unavailable?: boolean | null };
  const budgetContext = patch.budgetContext ?? current.budgetContext;
  const next = { ephemeris: current.ephemeris, budgetContext, sharedContext: budgetContext && (patch.sharedContext ?? current.sharedContext) };
  checkKindContext(next);
  // Its contexts follow its budget fields only (its label, look or « Indisponible » changed: they stay as they are).
  const contextsChange = next.budgetContext !== current.budgetContext || next.sharedContext !== current.sharedContext;
  if (contextsChange) await assertKindContextsKept(id, next);
  const unavailable = patch.unavailable ?? current.unavailable;
  const after = unavailable !== current.unavailable ? await settle((own) => own.map((rule) => (rule.typeId === id ? { ...rule, unavailable } : rule))) : NOTHING_AFTER;
  const type = await baseScheduleTypes.update(id, { ...changes, sharedContext: next.sharedContext, unavailable });
  if (unavailable !== current.unavailable) await prisma.workSchedule.updateMany({ where: { typeId: id }, data: { unavailable } });
  if (contextsChange) await syncKindContexts(id);
  await after();
  return type;
}

/**
 * Deletes a kind of time slots: its schedules stay, without kind (the working hours of the workspace), which may make
 * occurrences of routines disappear (asked first through `settle`).
 * @param {string} id Kind.
 * @param {ScheduleChangeSettler} [settle] Run once found, before it is deleted. Optional. Default = none.
 * @returns {Promise<void>}
 */
export async function deleteScheduleType(id: string, settle: ScheduleChangeSettler = NO_SETTLER): Promise<void> {
  await assertExists(prisma.scheduleType, id, 'Type de créneau');
  const after = await settle((own) => own.map((rule) => (rule.typeId === id ? { ...rule, typeId: null, kindArchived: false } : rule)));
  await scheduleTypes.remove(id);
  await after();
}

/**
 * Saves a kind of time slots.
 * @param {string | null} id Kind to change, or null to create one.
 * @param {ScheduleTypeInput} input Label, color and display.
 * @returns {Promise<ScheduleType>} Kind.
 */
export function saveScheduleType(id: string | null, input: ScheduleTypeInput): Promise<ScheduleType> {
  return id ? scheduleTypes.update(id, input) : scheduleTypes.create(input);
}

/** Schedule of another workspace (shown or named in this one), with its kind, workspace, and color and display here. */
export interface ForeignSchedule {
  rule: WorkScheduleRule;
  archived: boolean;
  typeLabel: string | null;
  color: string | null;
  display: ScheduleDisplay;
  workspace: { id: string; label: string };
}

/** Kind of schedules of another workspace (or its schedules without kind), with whether this one shows it. */
export interface ForeignScheduleKind {
  workspace: { id: string; label: string };
  /** None: the schedules without kind (working hours). */
  typeId: string | null;
  label: string;
  /** Color in this workspace: the subscription's, or the kind's. */
  color: string | null;
  /** Color of the kind in its workspace. */
  sourceColor: string | null;
  /** Display in this workspace: the subscription's, or the kind's. */
  display: ScheduleDisplay;
  /** The subscription sets a color or a display of its own. */
  customized: boolean;
  scheduleCount: number;
  subscribed: boolean;
  /** Kind archived in its workspace (no longer offered in a slot condition). */
  archived: boolean;
  /** A kind of éphémérides. */
  ephemeris: boolean;
  /** « Indisponible » in this workspace (set on its subscription; false when not subscribed). */
  unavailable: boolean;
}

/** Look of a subscription as stored. */
type StoredLook = {
  color: string | null;
  dayDisplay: string | null;
  dayBar: boolean | null;
  monthDisplay: string | null;
};
const lookSelect = {
  color: true,
  dayDisplay: true,
  dayBar: true,
  monthDisplay: true,
} as const;

/**
 * Color and display of a kind in this workspace: those of its subscription, or its own.
 * @param {StoredLook | undefined} look Subscription.
 * @param {{ color: string | null, dayDisplay: string, dayBar: boolean, monthDisplay: string } | null} type Kind (or the default kind of its workspace).
 * @returns {{ color: string | null, display: ScheduleDisplay, customized: boolean }} Look.
 */
function lookOf(
  look: StoredLook | undefined,
  type: {
    color: string | null;
    dayDisplay: string;
    dayBar: boolean;
    monthDisplay: string;
  } | null,
): { color: string | null; display: ScheduleDisplay; customized: boolean } {
  const own = readScheduleDisplay(type);
  return {
    color: look?.color ?? type?.color ?? null,
    display: readScheduleDisplay({
      dayDisplay: look?.dayDisplay ?? own.dayDisplay,
      dayBar: look?.dayBar ?? own.dayBar,
      monthDisplay: look?.monthDisplay ?? own.monthDisplay,
    }),
    customized: Boolean(look && (look.color !== null || look.dayDisplay !== null || look.dayBar !== null || look.monthDisplay !== null)),
  };
}

/** Default kind of a workspace as stored on it: its schedules without kind. */
const defaultKindSelect = {
  scheduleLabel: true,
  scheduleColor: true,
  scheduleDayDisplay: true,
  scheduleDayBar: true,
  scheduleMonthDisplay: true,
} as const;

/** Default kind of a workspace: label, color and display of its schedules without kind. */
export interface DefaultScheduleKind {
  label: string;
  color: string | null;
  display: ScheduleDisplay;
}

/**
 * Default kind of a workspace read from its columns.
 * @param {{ scheduleLabel: string | null, scheduleColor: string | null, scheduleDayDisplay: string, scheduleDayBar: boolean, scheduleMonthDisplay: string }} workspace Workspace.
 * @returns {DefaultScheduleKind} Kind.
 */
function defaultKindOf(workspace: {
  scheduleLabel: string | null;
  scheduleColor: string | null;
  scheduleDayDisplay: string;
  scheduleDayBar: boolean;
  scheduleMonthDisplay: string;
}): DefaultScheduleKind {
  return {
    label: workspace.scheduleLabel || DEFAULT_SCHEDULE_KIND_LABEL,
    color: workspace.scheduleColor,
    display: readScheduleDisplay({
      dayDisplay: workspace.scheduleDayDisplay,
      dayBar: workspace.scheduleDayBar,
      monthDisplay: workspace.scheduleMonthDisplay,
    }),
  };
}

/**
 * Default kind of this workspace: its schedules without kind.
 * @returns {Promise<DefaultScheduleKind>} Kind.
 */
export async function defaultScheduleKind(): Promise<DefaultScheduleKind> {
  const workspace = await currentWorkspaceFields(defaultKindSelect);
  return defaultKindOf(workspace);
}

/**
 * Changes a setting stored on the columns of the current workspace, field by field: the setting as stored with the
 * fields given, checked as a whole (`checkedPatch`: a value invalid refused under its field), then the columns of the
 * fields given only written (a field omitted stays as stored).
 * @param {S} schema Schema of the whole setting.
 * @param {z.input<S>} stored Setting as stored, in the shape of the schema.
 * @param {Partial<z.input<S>>} changes Fields given.
 * @param {{ columns: Record<string, string>, select: Sel, stored?: (field: string, value: unknown) => unknown }} options Column of each field, columns read back, value stored of a field checked (none: as checked). `stored` optional.
 * @returns {Promise<Prisma.WorkspaceGetPayload<{ select: Sel }>>} Columns read back.
 */
async function patchWorkspaceSetting<S extends z.ZodType<Record<string, unknown>, Record<string, unknown>>, Sel extends Prisma.WorkspaceSelect>(
  schema: S,
  stored: z.input<S>,
  changes: Partial<z.input<S>>,
  { columns, select, stored: storedValue = (_field, value) => value }: { columns: Record<string, string>; select: Sel; stored?: (field: string, value: unknown) => unknown },
): Promise<Prisma.WorkspaceGetPayload<{ select: Sel }>> {
  const { given } = checkedPatch(schema, stored, changes);
  const data = Object.fromEntries(Object.entries(given).map(([field, value]) => [columns[field], storedValue(field, value)]));
  return unscopedPrisma.workspace.update({ where: { id: currentWorkspaceId() }, data, select });
}

/** Column of the workspace of each field of its default kind. */
const DEFAULT_KIND_COLUMNS = {
  label: 'scheduleLabel',
  color: 'scheduleColor',
  dayDisplay: 'scheduleDayDisplay',
  dayBar: 'scheduleDayBar',
  monthDisplay: 'scheduleMonthDisplay',
} as const;

/**
 * Changes the default kind of this workspace, field by field: label (empty: 'Travail'), color (null: none, the green
 * of working hours) and display of its schedules without kind; a field omitted stays as stored. The kind patched is
 * checked as a whole (`checkedPatch`), only the fields given are written.
 * @param {Partial<DefaultScheduleKindInput>} changes Fields changed.
 * @returns {Promise<DefaultScheduleKind>} Kind.
 */
export async function saveDefaultScheduleKind(changes: Partial<DefaultScheduleKindInput>): Promise<DefaultScheduleKind> {
  const stored = defaultKindOf(await currentWorkspaceFields(defaultKindSelect));
  const workspace = await patchWorkspaceSetting(defaultScheduleKindSchema, { label: stored.label, color: stored.color, ...stored.display }, changes, {
    columns: DEFAULT_KIND_COLUMNS,
    select: defaultKindSelect,
    // An empty label: none stored (« Travail »).
    stored: (field, value) => (field === 'label' ? value || null : value),
  });
  return defaultKindOf(workspace);
}

/** Birthdays display of a workspace as stored on it. */
const birthdayLookSelect = {
  birthdayShown: true,
  birthdayColor: true,
} as const;

/** Birthdays of the people of a workspace in its calendar (all-day events): shown or not, and color. */
export interface BirthdayLook {
  shown: boolean;
  color: string | null;
}

/**
 * Birthdays display of a workspace read from its columns.
 * @param {{ birthdayShown: boolean, birthdayColor: string | null }} workspace Workspace.
 * @returns {BirthdayLook} Display.
 */
function birthdayLookOf(workspace: { birthdayShown: boolean; birthdayColor: string | null }): BirthdayLook {
  return { shown: workspace.birthdayShown, color: workspace.birthdayColor };
}

/**
 * Birthdays display of this workspace.
 * @returns {Promise<BirthdayLook>} Display.
 */
export async function birthdayLook(): Promise<BirthdayLook> {
  return birthdayLookOf(await currentWorkspaceFields(birthdayLookSelect));
}

/**
 * Changes the birthdays display of this workspace, field by field: shown or not in its calendar (hidden, their
 * reminders still ring) and color (null: none, the gray of the éphémérides); a field omitted stays as stored.
 * @param {Partial<BirthdayLookInput>} changes Fields changed.
 * @returns {Promise<BirthdayLook>} Display.
 */
export async function saveBirthdayLook(changes: Partial<BirthdayLookInput>): Promise<BirthdayLook> {
  const stored = birthdayLookOf(await currentWorkspaceFields(birthdayLookSelect));
  const workspace = await patchWorkspaceSetting(birthdayLookSchema, stored, changes, { columns: { shown: 'birthdayShown', color: 'birthdayColor' }, select: birthdayLookSelect });
  return birthdayLookOf(workspace);
}

/**
 * Default kind of a workspace as a kind, for the look of its subscriptions.
 * @param {DefaultScheduleKind} kind Default kind.
 * @returns {{ color: string | null, dayDisplay: string, dayBar: boolean, monthDisplay: string }} Kind.
 */
const asKind = (kind: DefaultScheduleKind) => ({
  color: kind.color,
  ...kind.display,
});

/**
 * Kinds of schedules of the other workspaces (with their schedules without kind, when there are), by workspace,
 * with whether this one shows them.
 * @returns {Promise<ForeignScheduleKind[]>} Kinds.
 */
export async function foreignScheduleKinds(): Promise<ForeignScheduleKind[]> {
  const subscriptions = await scheduleSubscriptions();
  const subscribed = new Map(subscriptions.map((item) => [foreignSlotKind(item.sourceWorkspaceId, item.typeId), item]));
  const workspaces = await unscopedPrisma.workspace.findMany({
    where: { id: { not: currentWorkspaceId() } },
    orderBy: BY_POSITION,
    select: {
      id: true,
      label: true,
      ...defaultKindSelect,
      scheduleTypes: {
        orderBy: BY_POSITION,
        select: {
          id: true,
          label: true,
          color: true,
          dayDisplay: true,
          dayBar: true,
          monthDisplay: true,
          archivedAt: true,
          ephemeris: true,
          _count: { select: { schedules: true } },
        },
      },
      // The working hours: its créneaux without kind (its éphémérides without kind are of no kind).
      workSchedules: { where: { typeId: null, ephemeris: false }, select: { id: true } },
    },
  });
  return workspaces.flatMap((workspace) => {
    const untyped = defaultKindOf(workspace);
    return [
      ...(workspace.workSchedules.length
        ? [
            {
              workspace: { id: workspace.id, label: workspace.label },
              typeId: null,
              label: untyped.label,
              sourceColor: untyped.color,
              ...lookOf(subscribed.get(foreignSlotKind(workspace.id, null)), asKind(untyped)),
              scheduleCount: workspace.workSchedules.length,
              subscribed: subscribed.has(foreignSlotKind(workspace.id, null)),
              archived: false,
              ephemeris: false,
              unavailable: Boolean(subscribed.get(foreignSlotKind(workspace.id, null))?.unavailable),
            },
          ]
        : []),
      ...workspace.scheduleTypes.map((type) => ({
        workspace: { id: workspace.id, label: workspace.label },
        typeId: type.id,
        label: type.label,
        sourceColor: type.color,
        ...lookOf(subscribed.get(foreignSlotKind(workspace.id, type.id)), type),
        scheduleCount: type._count.schedules,
        subscribed: subscribed.has(foreignSlotKind(workspace.id, type.id)),
        archived: type.archivedAt !== null,
        ephemeris: type.ephemeris,
        unavailable: Boolean(subscribed.get(foreignSlotKind(workspace.id, type.id))?.unavailable),
      })),
    ];
  });
}

/** Subscription of this workspace to a kind of schedules of another one, with its look and its « Indisponible ». */
type StoredSubscription = { sourceWorkspaceId: string; typeId: string | null; unavailable: boolean } & StoredLook;

/**
 * Subscriptions of this workspace to the kinds of schedules of other workspaces, with their look and « Indisponible ».
 * @returns {Promise<StoredSubscription[]>} Subscriptions.
 */
function scheduleSubscriptions(): Promise<StoredSubscription[]> {
  return prisma.workScheduleSubscription.findMany({ select: { sourceWorkspaceId: true, typeId: true, unavailable: true, ...lookSelect } });
}

/**
 * Whether a schedule of another workspace is « Indisponible » here: the subscription of this workspace to its kind
 * (to its schedules without kind: its créneaux only, an éphéméride without kind is of no kind) says so, whatever its
 * own workspace says.
 * @param {readonly { sourceWorkspaceId: string, typeId: string | null, unavailable: boolean }[]} subscriptions Subscriptions of this workspace.
 * @returns {(workspaceId: string, rule: Pick<WorkScheduleRule, 'typeId' | 'ephemeris'>) => boolean} Test.
 */
export function subscribedUnavailability(
  subscriptions: readonly { sourceWorkspaceId: string; typeId: string | null; unavailable: boolean }[],
): (workspaceId: string, rule: Pick<WorkScheduleRule, 'typeId' | 'ephemeris'>) => boolean {
  const kinds = new Set(subscriptions.filter((item) => item.unavailable).map((item) => foreignSlotKind(item.sourceWorkspaceId, item.typeId)));
  return (workspaceId, rule) => Boolean(rule.typeId || !rule.ephemeris) && kinds.has(foreignSlotKind(workspaceId, rule.typeId ?? null));
}

/**
 * Schedules of the kinds of other workspaces this one shows (those added later too).
 * @returns {Promise<ForeignSchedule[]>} Schedules.
 */
export async function subscribedSchedules(): Promise<ForeignSchedule[]> {
  const subscriptions = await scheduleSubscriptions();
  if (!subscriptions.length) return [];
  // Without kind: the working hours, its créneaux only.
  return foreignSchedules(
    { OR: subscriptions.map((item) => ({ workspaceId: item.sourceWorkspaceId, typeId: item.typeId, ...(item.typeId ? {} : { ephemeris: false }) })) },
    subscriptions,
  );
}

/**
 * Every schedule of the other workspaces of the user (archived ones too), shown or not: what a slot condition can
 * name of them.
 * @returns {Promise<ForeignSchedule[]>} Schedules.
 */
export async function otherWorkspaceSchedules(): Promise<ForeignSchedule[]> {
  return foreignSchedules({ workspaceId: { not: currentWorkspaceId() } }, await scheduleSubscriptions());
}

/**
 * Schedules of other workspaces, with their color and display here (those of their subscription, else of their kind).
 * @param {Prisma.WorkScheduleWhereInput} where Schedules wanted (of other workspaces).
 * Their « Indisponible » is that of this workspace (`subscribedUnavailability`), never that of their own.
 * @param {readonly StoredSubscription[]} subscriptions Subscriptions of this workspace.
 * @returns {Promise<ForeignSchedule[]>} Schedules.
 */
async function foreignSchedules(where: Prisma.WorkScheduleWhereInput, subscriptions: readonly StoredSubscription[]): Promise<ForeignSchedule[]> {
  const lookByKind = new Map(subscriptions.map((item) => [foreignSlotKind(item.sourceWorkspaceId, item.typeId), item]));
  const unavailableHere = subscribedUnavailability(subscriptions);
  const schedules = await unscopedPrisma.workSchedule.findMany({
    where,
    orderBy: [{ startDate: 'asc' }, { createdAt: 'asc' }],
    include: {
      type: {
        select: {
          label: true,
          color: true,
          dayDisplay: true,
          dayBar: true,
          monthDisplay: true,
          archivedAt: true,
        },
      },
      workspace: { select: { id: true, label: true, ...defaultKindSelect } },
    },
  });
  return schedules.map((schedule) => {
    const untyped = defaultKindOf(schedule.workspace);
    // An éphéméride without kind: none (no default kind, no color: the web gives it its own).
    const loose = !schedule.type && schedule.ephemeris;
    const { color, display } = lookOf(lookByKind.get(foreignSlotKind(schedule.workspaceId, schedule.typeId)), schedule.type ?? (loose ? null : asKind(untyped)));
    const rule = scheduleRule(schedule);
    return {
      rule: { ...rule, unavailable: unavailableHere(schedule.workspaceId, rule) },
      archived: schedule.archivedAt !== null,
      typeLabel: schedule.type?.label ?? (loose ? UNTYPED_EPHEMERIS_LABEL : untyped.label),
      color,
      display,
      workspace: { id: schedule.workspace.id, label: schedule.workspace.label },
    };
  });
}

/**
 * Color and display of a kind of schedules subscribed to, in this workspace (none: those of the kind).
 * @param {string} sourceWorkspaceId Workspace of the schedules.
 * @param {string | null} typeId Kind; none: the schedules without kind.
 * @param {ScheduleSubscriptionLook} input Color and display.
 * @returns {Promise<void>}
 */
export async function setScheduleSubscriptionLook(sourceWorkspaceId: string, typeId: string | null, input: ScheduleSubscriptionLook): Promise<void> {
  const data = parseInput(scheduleSubscriptionLookSchema, input);
  const { count } = await prisma.workScheduleSubscription.updateMany({
    where: { sourceWorkspaceId, typeId },
    data,
  });
  if (!count) throw notFound('Abonnement');
}

/**
 * Sets a kind of schedules of another workspace subscribed to (or its schedules without kind) « Indisponible » in
 * this workspace, or back: nothing of this workspace is scheduled during their slots (their own workspace decides for
 * itself). The occurrences of routines it makes disappear are asked first through `settle`.
 * @param {string} sourceWorkspaceId Workspace of the schedules.
 * @param {string | null} typeId Kind; none: the schedules without kind.
 * @param {boolean} unavailable « Indisponible ».
 * @param {(change: { sourceWorkspaceId: string, typeId: string | null, unavailable: boolean }) => Promise<AfterSave>} [settle] Run once checked, before it is saved; what it returns runs once saved. Optional. Default = none.
 * @returns {Promise<void>}
 */
export async function setScheduleSubscriptionUnavailable(
  sourceWorkspaceId: string,
  typeId: string | null,
  unavailable: boolean,
  settle: (change: { sourceWorkspaceId: string; typeId: string | null; unavailable: boolean }) => Promise<AfterSave> = async () => NOTHING_AFTER,
): Promise<void> {
  const current = await orNotFound(prisma.workScheduleSubscription.findFirst({ where: { sourceWorkspaceId, typeId }, select: { unavailable: true } }), 'Abonnement');
  if (current.unavailable === unavailable) return;
  const after = await settle({ sourceWorkspaceId, typeId, unavailable });
  await prisma.workScheduleSubscription.updateMany({ where: { sourceWorkspaceId, typeId }, data: { unavailable } });
  await after();
}

/**
 * Shows a kind of schedules of another workspace (or its schedules without kind) in this one, read only; an archived
 * kind is refused (« Ce type est archivé. »: it is not restored from here).
 * @param {string} sourceWorkspaceId Workspace of the schedules.
 * @param {string | null} typeId Kind; none: the schedules without kind.
 * @returns {Promise<void>}
 */
export async function subscribeScheduleKind(sourceWorkspaceId: string, typeId: string | null): Promise<void> {
  if (sourceWorkspaceId === currentWorkspaceId()) throw clientError('BAD_USER_INPUT', 'Ces créneaux appartiennent déjà à cet espace.');
  await assertExists(unscopedPrisma.workspace, sourceWorkspaceId, 'Espace');
  if (typeId) {
    const type = await orNotFound(unscopedPrisma.scheduleType.findFirst({ where: { id: typeId, workspaceId: sourceWorkspaceId }, select: { archivedAt: true } }), 'Type de créneau');
    refuseForeignArchived(type, 'scheduleType');
  }
  // Already shown: nothing to do (the database holds one per kind, a partial index for the schedules without kind).
  if (
    await prisma.workScheduleSubscription.findFirst({
      where: { sourceWorkspaceId, typeId },
      select: { id: true },
    })
  )
    return;
  await prisma.workScheduleSubscription.create({ data: { sourceWorkspaceId, typeId } }).catch((error: unknown) => {
    // Subscribed meanwhile (another tab): it is shown, as asked.
    if (!isUniqueConflict(error)) throw error;
  });
}

/**
 * Stops showing a kind of schedules of another workspace.
 * @param {string} sourceWorkspaceId Workspace of the schedules.
 * @param {string | null} typeId Kind; none: the schedules without kind.
 * @returns {Promise<void>}
 */
export async function unsubscribeScheduleKind(sourceWorkspaceId: string, typeId: string | null): Promise<void> {
  await prisma.workScheduleSubscription.deleteMany({
    where: { sourceWorkspaceId, typeId },
  });
}
