import { momentPossible, momentsDone, parseOptionalDay, sumOf } from '@ordo/shared';
import { addDays, daysBetween, formatDay, movedFrom, parisInstant, parseDay, readDeadTimes, readOpens, readReminders, reminderDaysAhead, type RoutineInput, type RoutineMoveTimes } from '@ordo/shared';
import { prisma } from '../../db';
import { reloaded, reloadedAll } from '../reload';
import { env } from '../../env';
import { clientError, orNotFound } from '../errors';
import * as occurrences from '../../services/routines/routine-occurrences';
import * as routines from '../../services/routines/routines';
import { convertRoutineToTask, convertTaskToRoutine } from '../../services/routines/conversion';
import type { Context } from '../context';
import { perRequest } from '../batch';
import { NOT_DRAFT } from '../../services/core/drafts';
import { BY_POSITION } from '../../services/core/ordering';
import { subtreeIds } from '../../services/core/trees';
import { RemovedLinksResult, removedLinks } from '../removed-links';
import { NEW_DRAFT_DESCRIPTION, UNDONE_DRAFT_BY_CASCADE_DESCRIPTION } from '../label-inputs';
import { builder, type InputFields } from '../builder';
import { locatedChanges, locatedInput, locationInputFields, TRAVEL_DESCRIPTIONS, travelInputFields } from '../located-fields';
import { ItemLinkInput, ItemLinkRef } from '../link-fields';
import { ReminderInput, ReminderRef } from '../reminder-fields';
import { DeadTimeInput, DeadTimeRef } from '../dead-time-fields';
import { chosenRule, CommentSnapshotInput, CommentSnapshotRef, CONFIRM_LOSS_DESCRIPTION, MOVED_RULE_DESCRIPTION } from '../occurrence-fields';
import { readLinks } from '../../services/core/links';
import { linkedDocumentsInputFields } from '../document-fields';
import { relationIds } from '../relation-fields';
import { EventScope } from './calendar';
import { parisToday } from '../../today';
import { effectiveRoutineOf, type StoredInheritingRoutine } from '../../services/routines/routine-inheritance';
import { FieldOriginRef, RoutineInheritableFieldEnum } from '../inheritance-fields';
import type { EffectiveRoutine, RoutineInheritableField } from '@ordo/shared';

/** Selection computing the occurrences and times of the day of a routine (its parent's « quand » when it inherits it). */
const TIMING = {
  id: true,
  parentId: true,
  inheritedFields: true,
  archivedAt: true,
  startDate: true,
  recurrence: true,
  cases: true,
  exceptions: true,
  fromTime: true,
  dueTime: true,
  opensOn: true,
  scheduleIds: true,
  excludedScheduleIds: true,
  moments: true,
  slotCondition: true,
} as const;

/** Slots of the workspace for the slot rules of the routines, loaded once per request. */
const slotsOf = perRequest(occurrences.loadScheduleContext);

/** Time of the day of an occurrence, with its state. */
interface SlotState {
  index: number;
  fromTime: string | null;
  dueTime: string | null;
  optional: boolean;
  done: boolean;
  /** When it was done (its tick); null: not ticked. */
  doneAt: Date | null;
  /** Windows it can be done in that day (several where slots cut it). */
  windows: { fromTime: string | null; dueTime: string | null }[];
  /** Possible on some day of its occurrence (`momentPossible` over the occurrence, before its windows are read for a day). */
  possible: boolean;
  /** Rank of the moment of its rule (or of its case) it comes from. */
  moment: number;
  /** Its window starting that day running past midnight: days after that day it ends on; null: that day. Optional. */
  endDays?: number | null;
  /** Time it ends then (HH:MM; null: midnight). Optional. */
  endTime?: string | null;
  /** « Durée » of its moment (minutes); none: not said. Optional. */
  duration?: number | null;
  /** Start of its block placed by hand in the calendar (HH:MM); none: chained. Optional. */
  at?: string;
  /** Day its windows are those of (`occurrenceSlots`); none: not told. Optional. */
  windowsOn?: string | null;
}

/**
 * Times of the day of an occurrence of a routine, each with its tick (done, and when).
 * @param {occurrences.RoutineTiming} routine Routine.
 * @param {string | null} date Day that identifies the occurrence (null: none).
 * @param {Map<number, Date | null>} ticks When each time of the day ticked was done, by its index.
 * @param {occurrences.ScheduleContext} context Schedules of the workspace.
 * @returns {SlotState[]} Times of the day.
 */
const tickedSlots = (routine: occurrences.RoutineTiming, date: string | null, ticks: Map<number, Date | null>, context: occurrences.ScheduleContext): SlotState[] =>
  routines.slotsOf(routine, date, context).map((slot, index) => ({ index, ...slot, possible: momentPossible(slot), done: ticks.has(index), doneAt: ticks.get(index) ?? null }));

/**
 * Times of the day of an occurrence of a routine, each with its tick, as a day shows them (`slotsOnDay`: kept to the
 * hours its condition allows that day, those without any with no window unless ticked); without a day, as the occurrence has
 * them.
 * @param {occurrences.RoutineTiming} routine Routine.
 * @param {string} date Day that identifies the occurrence.
 * @param {Map<number, Date | null>} ticks When each time of the day ticked was done, by its index.
 * @param {occurrences.ScheduleContext} context Schedules of the workspace.
 * @param {string | null} day Day shown; null: none.
 * @returns {SlotState[]} Times of the day.
 */
const dayTickedSlots = (routine: occurrences.RoutineTiming, date: string, ticks: Map<number, Date | null>, context: occurrences.ScheduleContext, day: string | null): SlotState[] => {
  const slots = tickedSlots(routine, date, ticks, context);
  return day ? routines.slotsOnDay(routine, date, day, slots, context) : slots;
};

/**
 * Times of the day of the current occurrence of a routine (its next one before it starts), with those ticked.
 * @param {occurrences.RoutineTiming & { checks: occurrences.RoutineTick[] }} routine Routine with its latest checks.
 * @param {occurrences.ScheduleContext} context Schedules of the workspace.
 * @returns {{ date: string | null, slots: SlotState[] }} Day and its times.
 */
const slotStates = (routine: occurrences.RoutineTiming & { checks: occurrences.RoutineTick[] }, context: occurrences.ScheduleContext) => {
  const { current, next } = routines.occurrencesOf(routine, undefined, context);
  const date = current ?? next;
  const ticks = new Map((occurrences.ticksOf(routine, context) ?? []).filter((check) => current && formatDay(check.date) === current).map((check) => [check.slot, check.doneAt ?? null]));
  return { date, slots: tickedSlots(routine, date, ticks, context) };
};

/**
 * Time of the day to come: the first not ticked possible in the occurrence (a required one first), else the first not
 * ticked, else the first.
 * @param {SlotState[]} slots Times of the day.
 * @returns {SlotState | undefined} Time.
 */
const pendingSlot = (slots: SlotState[]) =>
  slots.find((slot) => !slot.done && !slot.optional && momentPossible(slot)) ?? slots.find((slot) => !slot.done && momentPossible(slot)) ?? slots.find((slot) => !slot.done) ?? slots[0];

const RoutineSlotRef = builder.objectRef<SlotState>('RoutineSlot').implement({
  description: 'Time of the day of an occurrence of a routine.',
  fields: (t) => ({
    index: t.exposeInt('index'),
    fromTime: t.exposeString('fromTime', { nullable: true }),
    dueTime: t.exposeString('dueTime', { nullable: true }),
    optional: t.exposeBoolean('optional'),
    done: t.exposeBoolean('done'),
    doneAt: t.expose('doneAt', { type: 'DateTime', nullable: true, description: 'When it was done (its tick); null: not ticked.' }),
    windows: t.field({ type: 'JSON', description: 'Windows it can be done in that day, [{ fromTime, dueTime, carried? }] (several where slots cut it; carried: the end of a window started a day before; none: its condition allows none that day, in the occurrences of a single day with dayList).', resolve: (slot) => slot.windows }),
    possible: t.exposeBoolean('possible', { description: 'Possible on some day of its occurrence (its days, its condition); false: it does not count (never required, never late, never reminded), whatever day its windows are read for.' }),
    endDays: t.int({ nullable: true, description: 'Its window starting that day running past midnight (a night « 22:00–06:00 »): days after that day it ends on (1); null: it ends that day.', resolve: (slot) => slot.endDays ?? null }),
    endTime: t.string({ nullable: true, description: 'Time its window running past midnight ends at (HH:MM, with endDays; null: midnight).', resolve: (slot) => slot.endTime ?? null }),
    duration: t.int({ nullable: true, description: '« Durée » of its moment: the minutes doing it takes (its block in the calendar); null: not said.', resolve: (slot) => slot.duration ?? null }),
    at: t.string({ nullable: true, description: 'Start of its block placed by hand in its range in the calendar (HH:MM, its exception: this occurrence only); null: chained with the others.', resolve: (slot) => slot.at ?? null }),
    windowsOn: t.field({
      type: 'Date',
      nullable: true,
      description: 'Day its windows are those of: the day the occurrence shows on, else the first day of its opening that allows it (a moment allowed another day only); null: not told.',
      resolve: (slot) => parseOptionalDay(slot.windowsOn ?? null),
    }),
  }),
});

const RoutineReminderSlotRef = builder.objectRef<routines.RoutineReminderOccurrence['slots'][number]>('RoutineReminderSlot').implement({
  fields: (t) => ({
    slot: t.exposeInt('slot', { description: 'Index of its time of the day.' }),
    fromTime: t.exposeString('fromTime', { nullable: true, description: 'Start of the time of the day (« dès », HH:MM); null: none.' }),
    dueTime: t.exposeString('dueTime', { nullable: true, description: 'End of the time of the day (« jusqu’à », HH:MM); null: none.' }),
    endDays: t.int({
      nullable: true,
      description: 'Days from the day its window starts to the day its end (dueTime) falls on: a window running past midnight (a night « 22:00–06:00 »: 1); null: the same day.',
      resolve: (slot) => slot.endDays ?? null,
    }),
  }),
});

const RoutineReminderOccurrenceRef = builder.objectRef<routines.RoutineReminderOccurrence>('RoutineReminderOccurrence').implement({
  description: 'Occurrence of a routine its reminders ring for (Paris time).',
  fields: (t) => ({
    date: t.field({ type: 'Date', description: 'Day that identifies the occurrence: its due day, or the day of its rule when moved and kept apart.', resolve: (occurrence) => parseDay(occurrence.date) }),
    dueDate: t.field({ type: 'Date', description: 'Real due day of the occurrence (the last day of its opening that its condition allows a moment on): the day of its reminders from the end.', resolve: (occurrence) => parseDay(occurrence.dueDate) }),
    day: t.field({ type: 'Date', description: 'Its first day (« Ouverture »).', resolve: (occurrence) => parseDay(occurrence.day) }),
    firstDay: t.field({
      type: 'Date',
      nullable: true,
      description: 'First day of its opening its condition allows one of its required times of the day not ticked on: the day its reminders counted from the opening ring on or count from (« À HH:MM », « N jours avant », « avant » the start or the end of the opening; the due day `date`: those from the end); null: none (those do not ring).',
      resolve: (occurrence) => parseOptionalDay(occurrence.firstDay),
    }),
    slots: t.field({ type: [RoutineReminderSlotRef], description: 'Its required times of the day not ticked (an optional one never rings) allowed on its real due day, with their hours that day (the moments its reminders « N min avant » the due day count from: `routineSlotAnchors`).', resolve: (occurrence) => occurrence.slots }),
    openingSlots: t.field({
      type: [RoutineReminderSlotRef],
      description: 'Its required times of the day not ticked (an optional one never rings) allowed on `firstDay`, with their hours that day (the moments its reminders « N min avant » the start or the end of the opening count from).',
      resolve: (occurrence) => occurrence.openingSlots,
    }),
  }),
});

/**
 * Due day of an occurrence of a routine, from the day that identifies it: its real one (`real`: the last day of it its
 * condition allows a moment on), else that of its rule (or the day it was moved to).
 * @param {occurrences.RoutineTiming} routine Routine.
 * @param {string | null} date Occurrence (the day that identifies it).
 * @param {occurrences.ScheduleContext} context Schedules of the workspace.
 * @param {boolean} [real] Its real due day. Optional. Default = true.
 * @returns {string | null} Due day.
 */
const dueDayOf = (routine: occurrences.RoutineTiming, date: string | null, context: occurrences.ScheduleContext, real = true): string | null => {
  if (!date) return null;
  const rule = routines.occurrenceDueDayOf(routine, date, context);
  // Computed once per routine and occurrence in a request.
  return real ? occurrences.remember(routine, context, `due|${date}`, () => routines.occurrenceOn(routine, date, context)?.due ?? rule) : rule;
};

/** Checks loaded to know the times ticked today. */
const TODAY_CHECKS = { checks: occurrences.LATEST_CHECKS } as const;

/** Ticked occurrences loaded with a routine (the latest ones). */
const RECENT_CHECKS = 30;

/**
 * Routine as it goes (`effectiveRoutine`), the routines of the workspace loaded once per request (with the schedules
 * its occurrences are computed from).
 * @param {Context} ctx GraphQL context.
 * @param {string} id Routine.
 * @returns {Promise<EffectiveRoutine<StoredInheritingRoutine>>} Effective routine.
 */
async function goesBy(ctx: Context, id: string): Promise<EffectiveRoutine<StoredInheritingRoutine>> {
  const routine = effectiveRoutineOf((await slotsOf(ctx)).routines!, id);
  if (!routine) throw new Error(`Routine ${id} missing from its workspace.`);
  return routine;
}

/** Values a routine goes by: its own, or inherited from its parent. */
const RoutineEffectiveRef = builder.objectRef<StoredInheritingRoutine>('RoutineEffective').implement({
  description:
    'Values a routine goes by: each inherited field from its parent, live. Its « quand » (startDate, recurrence, cases, moments, exceptions, opensOn) is given here; its occurrences (currentDate, slots, routineOccurrences…) are computed from it.',
  fields: (t) => ({
    projectId: t.exposeID('projectId', { nullable: true }),
    assigneeIds: t.idList({ resolve: (routine) => routine.assigneeIds }),
    beneficiaryIds: t.idList({ resolve: (routine) => routine.beneficiaryIds }),
    beneficiaryRelationIds: t.idList({ resolve: (routine) => routine.beneficiaryRelationIds }),
    categoryIds: t.idList({ resolve: (routine) => routine.categoryIds }),
    priorityId: t.exposeID('priorityId', { nullable: true }),
    slotCondition: t.field({ type: 'JSON', nullable: true, resolve: (routine) => occurrences.storedCondition(routine) }),
    opensOn: t.field({ type: 'JSON', nullable: true, resolve: (routine) => readOpens(routine.opensOn) }),
    location: t.exposeString('location', { nullable: true }),
    locationLat: t.exposeFloat('locationLat', { nullable: true }),
    locationLon: t.exposeFloat('locationLon', { nullable: true }),
    startDate: t.field({ type: 'Date', resolve: (routine) => routine.startDate }),
    recurrence: t.field({ type: 'JSON', resolve: (routine) => occurrences.storedRhythm(routine) ?? routine.recurrence }),
    cases: t.field({ type: 'JSON', resolve: (routine) => occurrences.storedCaseRhythms(routine) }),
    moments: t.field({ type: 'JSON', resolve: (routine) => occurrences.storedMoments(routine) }),
    exceptions: t.field({ type: 'JSON', resolve: (routine) => occurrences.storedRoutineExceptions(routine.exceptions) }),
  }),
});

/** Selection of one sub-routine neither archived nor a draft: a routine that has one is a group (never ticked). */
const ACTIVE_CHILD = { children: { where: { archivedAt: null, ...NOT_DRAFT }, select: { id: true }, take: 1 } } as const;

export const RoutineRef = builder.prismaObject('Routine', {
  description: 'Task repeating on a calendar rule, ticked once done for its current occurrence.',
  fields: (t) => ({
    id: t.exposeID('id'),
    label: t.exposeString('label'),
    description: t.exposeString('description', { nullable: true }),
    categoryIds: t.idList(relationIds('categories', { description: 'Categories it is shown in.', key: 'categoryId' })),
    priorityId: t.exposeID('priorityId', { nullable: true, description: 'Priority, from the list of the tasks (its own: see effective).' }),
    typeId: t.exposeID('typeId', { nullable: true, description: 'Type, from the list of the tasks.' }),
    parentId: t.exposeID('parentId', { nullable: true }),
    inheritedFields: t.field({
      type: [RoutineInheritableFieldEnum],
      description: 'Fields it takes from its parent, live; none for a top-level routine.',
      resolve: (routine) => routine.inheritedFields as RoutineInheritableField[],
    }),
    effective: t.field({ type: RoutineEffectiveRef, description: 'Values it goes by.', resolve: async (routine, _args, ctx) => (await goesBy(ctx, routine.id)).routine }),
    inheritance: t.field({
      type: [FieldOriginRef],
      description: 'State (inherited, own, emptied on purpose) and source of each inherited field.',
      resolve: async (routine, _args, ctx) => (await goesBy(ctx, routine.id)).origins,
    }),
    startDate: t.expose('startDate', { type: 'Date' }),
    recurrence: t.field({
      type: 'JSON',
      description: 'Rule of its repetition, its rhythm alone (every day for one saved following calendar schedules); its exceptions are in the field exceptions.',
      select: { recurrence: true, scheduleIds: true, slotCondition: true },
      resolve: (routine) => occurrences.storedRhythm(routine) ?? routine.recurrence,
    }),
    projectId: t.exposeID('projectId', { nullable: true }),
    fromTime: t.exposeString('fromTime', { nullable: true, description: 'Time to do it from (HH:MM), its own (see windowFrom).' }),
    slotCondition: t.field({
      type: 'JSON',
      nullable: true,
      description: 'Following its rule: on or out of calendar schedules, in groups combined with and / or (the filters of the tables); null: any time.',
      resolve: (routine) => occurrences.storedCondition(routine),
    }),
    moments: t.field({ type: 'JSON', description: 'Moments following its rule or its schedules, [{ fromTime, dueTime, minutes, duration?, optional, onWeekdays? }]: their range (start, end time, its length in minutes, over several days too), their « Durée » (`duration`: the time doing it takes, in minutes, within the range) and the weekdays they start on within each occurrence when the occurrences can fall on several weekdays (`onWeekdays`, 1 Monday to 7; none: every day; none of them in an occurrence: not possible in it, except an occurrence moved, which keeps the moments possible on its day of origin).', resolve: (routine) => occurrences.storedMoments(routine) }),
    reminders: t.field({
      type: [ReminderRef],
      description: 'Reminders: minutes (24 hours at most) before the start or the end of each time of the day on the first day (« Ouverture ») or the due day of an occurrence (`anchor`), or a time of one of those days or of some days before it.',
      resolve: (routine) => readReminders(routine.reminders),
    }),
    deadTimes: t.field({ type: [DeadTimeRef], description: '« Temps morts »: waits a timer is launched for from an occurrence.', resolve: (routine) => readDeadTimes(routine.deadTimes) }),
    reminderOccurrences: t.field({
      type: [RoutineReminderOccurrenceRef],
      description: 'Occurrences its reminders ring for: its current one while not done and its next one, and those opening within the days of its reminders « N jours avant ».',
      select: { ...TIMING, ...TODAY_CHECKS, reminders: true },
      resolve: async (routine, _args, ctx) => {
        const reminders = readReminders(routine.reminders);
        return reminders.length ? routines.reminderOccurrences(routine, await slotsOf(ctx), reminderDaysAhead(reminders)) : [];
      },
    }),
    opensOn: t.field({
      type: 'JSON',
      nullable: true,
      description: '« Ouverture » of the occurrences of its rule: { mode: DAY | WEEKDAY | WEEK | BEFORE, … }; null: from their first day.',
      resolve: (routine) => readOpens(routine.opensOn),
    }),
    windowFrom: t.string({
      nullable: true,
      description: 'Time to do it from on its current (or next) occurrence, for its time of the day to come: its own, its case’s or its schedule’s.',
      select: { ...TIMING, ...TODAY_CHECKS },
      resolve: async (routine, _args, ctx) => pendingSlot(slotStates(routine, await slotsOf(ctx)).slots)?.fromTime ?? null,
    }),
    windowTo: t.string({
      nullable: true,
      description: 'Latest time to do it by on its current (or next) occurrence, for its time of the day to come.',
      select: { ...TIMING, ...TODAY_CHECKS },
      resolve: async (routine, _args, ctx) => pendingSlot(slotStates(routine, await slotsOf(ctx)).slots)?.dueTime ?? null,
    }),
    dueTime: t.exposeString('dueTime', { nullable: true, description: 'Latest time to do it by (HH:MM).' }),
    location: t.exposeString('location', { nullable: true }),
    locationLat: t.exposeFloat('locationLat', { nullable: true }),
    locationLon: t.exposeFloat('locationLon', { nullable: true }),
    links: t.field({ type: [ItemLinkRef], description: 'Links, as those of the events.', resolve: (routine) => readLinks(routine.links) }),
    travelBefore: t.exposeInt('travelBefore', { description: TRAVEL_DESCRIPTIONS.before }),
    travelAfter: t.exposeInt('travelAfter', { description: TRAVEL_DESCRIPTIONS.after }),
    position: t.exposeInt('position', { description: 'Global manual order of every routine (not among siblings).' }),
    assigneeIds: t.idList(relationIds('assignees', { key: 'contributorId' })),
    beneficiaryIds: t.idList(relationIds('beneficiaries', { description: '« Bénéficiaires »: contributors it is for.', key: 'contributorId' })),
    beneficiaryRelationIds: t.idList(relationIds('beneficiaryRelations', { description: '« Bénéficiaires »: relations it is for.', key: 'relationId' })),
    libraryDocumentIds: t.idList(relationIds('libraryDocuments', { description: 'Documents of the library linked to it (not inherited).' })),
    projectResourceIds: t.idList(relationIds('projectResources', { description: 'Documents of projects linked to it, of its project tree (not inherited).', key: 'resourceId' })),
    requiredIds: t.idList({
      description: 'Routines to do before this one.',
      select: { requires: { select: { requiredId: true } } },
      resolve: (routine) => routine.requires.map((dependency) => dependency.requiredId),
    }),
    relatedIds: t.idList({
      description: '« Relative à »: routines related to this one (both ways).',
      select: { relationsA: { select: { routineBId: true } }, relationsB: { select: { routineAId: true } } },
      resolve: (routine) => [...routine.relationsA.map((link) => link.routineBId), ...routine.relationsB.map((link) => link.routineAId)],
    }),
    currentDate: t.field({
      type: 'Date',
      nullable: true,
      description:
        'Current occurrence, by the day that identifies it (its due day, or the day of its rule when moved and kept apart): the last one on or before today (null before the start or after the end); two due the same day, the first not done yet.',
      select: { ...TIMING, ...TODAY_CHECKS },
      resolve: async (routine, _args, ctx) => parseOptionalDay(routines.occurrencesOf(routine, undefined, await slotsOf(ctx)).current),
    }),
    currentDueDate: t.field({
      type: 'Date',
      nullable: true,
      description: 'Real due day of the current occurrence: the last day of it that its condition allows a moment on (its due day, currentDate unless moved and kept apart, when that day does).',
      select: { ...TIMING, ...TODAY_CHECKS },
      resolve: async (routine, _args, ctx) => parseOptionalDay(dueDayOf(routine, routines.occurrencesOf(routine, undefined, await slotsOf(ctx)).current, await slotsOf(ctx))),
    }),
    currentLateFrom: t.field({
      type: 'DateTime',
      nullable: true,
      description: 'Instant the current occurrence is late from: the midnight after its real due day, or the end of the last window of its moments started on its due day (a night due Monday: Tuesday 06:00, Paris time). Null: no current occurrence.',
      select: { ...TIMING, ...TODAY_CHECKS },
      resolve: async (routine, _args, ctx) => {
        const schedules = await slotsOf(ctx);
        const current = routines.occurrencesOf(routine, undefined, schedules).current;
        return current ? routines.occurrenceEndOf(routine, current, schedules).lateFrom : null;
      },
    }),
    currentRuleDueDate: t.field({
      type: 'Date',
      nullable: true,
      description: 'Due day of the current occurrence by its rule (currentDate unless moved and kept apart), before its condition moves it back.',
      select: { ...TIMING, ...TODAY_CHECKS },
      resolve: async (routine, _args, ctx) => parseOptionalDay(dueDayOf(routine, routines.occurrencesOf(routine, undefined, await slotsOf(ctx)).current, await slotsOf(ctx), false)),
    }),
    firstDate: t.field({
      type: 'Date',
      nullable: true,
      description: 'First occurrence of the routine (from its start).',
      select: TIMING,
      resolve: async (routine, _args, ctx) => parseOptionalDay(routines.firstOccurrence(routine, await slotsOf(ctx))),
    }),
    nextDate: t.field({
      type: 'Date',
      nullable: true,
      description: 'First occurrence after today, by the day that identifies it.',
      select: { ...TIMING, ...TODAY_CHECKS },
      resolve: async (routine, _args, ctx) => parseOptionalDay(routines.occurrencesOf(routine, undefined, await slotsOf(ctx)).next),
    }),
    nextDueDate: t.field({
      type: 'Date',
      nullable: true,
      description: 'Real due day of the next occurrence (the last day of it that its condition allows a moment on; nextDate unless moved and kept apart).',
      select: { ...TIMING, ...TODAY_CHECKS },
      resolve: async (routine, _args, ctx) => parseOptionalDay(dueDayOf(routine, routines.occurrencesOf(routine, undefined, await slotsOf(ctx)).next, await slotsOf(ctx))),
    }),
    nextRuleDueDate: t.field({
      type: 'Date',
      nullable: true,
      description: 'Due day of the next occurrence by its rule (nextDate unless moved and kept apart), before its condition moves it back.',
      select: { ...TIMING, ...TODAY_CHECKS },
      resolve: async (routine, _args, ctx) => parseOptionalDay(dueDayOf(routine, routines.occurrencesOf(routine, undefined, await slotsOf(ctx)).next, await slotsOf(ctx), false)),
    }),
    cases: t.field({ type: 'JSON', description: 'Cases (days and times of the day), as read, their rules their rhythm alone (their exceptions are in the field exceptions); empty: its repetition.', resolve: (routine) => occurrences.storedCaseRhythms(routine) }),
    exceptions: t.field({
      type: 'JSON',
      description: 'Its own exceptions (inheriting its parent\'s, EXCEPTIONS: those it adds to them, effective.exceptions those it goes by): ' + '[{ date, to?, kind, startDate?, times, apart?, merged?, mergedRows?, previous? }] (YYYY-MM-DD), in the common shape of the exceptions, by day of the rule (date): NONE an occurrence « supprimée » (to: a period of them), CANCELLED « annulée » (shown struck through), MOVED « modifiée » (startDate: its new day; times: its times of the day changed, by moment); apart: moved onto a day that has its own and kept apart (identified by date); merged: merged into the occurrence of that day (no longer one of its own, taking no place in a number of times; mergedRows: the rows it brought); previous: cancelled or merged, the exception it had before ({ startDate?, times, apart? }), given back when that is undone.',
      select: { exceptions: true },
      resolve: (routine) => occurrences.storedRoutineExceptions(routine.exceptions),
    }),
    slots: t.field({
      type: [RoutineSlotRef],
      description: 'Times of the day of its current occurrence (its next one before it starts), with those ticked.',
      select: { ...TIMING, ...TODAY_CHECKS },
      resolve: async (routine, _args, ctx) => slotStates(routine, await slotsOf(ctx)).slots,
    }),
    done: t.boolean({
      description: 'Its current occurrence is done (`momentsDone`): at least one time of the day ticked, and every required one.',
      select: { ...TIMING, ...TODAY_CHECKS },
      resolve: async (routine, _args, ctx) => {
        const context = await slotsOf(ctx);
        const { current } = routines.occurrencesOf(routine, undefined, context);
        const { slots } = slotStates(routine, context);
        return current !== null && momentsDone(slots, (index) => slots[index].done);
      },
    }),
    hasSubRoutines: t.boolean({
      description: 'It has sub-routines neither archived nor drafts: a group of them and their template, never ticked nor late, no reminder of its own; its state of a day is read from those open that day not done yet, or done that day.',
      select: ACTIVE_CHILD,
      resolve: (routine) => routine.children.length > 0,
    }),
    doneDates: t.field({
      type: ['Date'],
      description: `Latest ticked occurrences (${RECENT_CHECKS} at most), latest first; none for a routine that has sub-routines not archived (its ticks of before are not read).`,
      select: { checks: { orderBy: { date: 'desc' }, take: RECENT_CHECKS, select: { date: true } }, ...ACTIVE_CHILD },
      resolve: (routine) => (routine.children.length ? [] : [...new Set(routine.checks.map((check) => formatDay(check.date)))].map(parseDay)),
    }),
    lastDoneAt: t.field({
      type: 'DateTime',
      nullable: true,
      description: 'Last time one of its times of the day was ticked; none for a routine that has sub-routines neither archived nor drafts (its ticks of before are not read).',
      select: { checks: { orderBy: { doneAt: 'desc' }, take: 1, select: { doneAt: true } }, ...ACTIVE_CHILD },
      resolve: (routine) => (routine.children.length ? null : (routine.checks[0]?.doneAt ?? null)),
    }),
    trackedSeconds: t.int({
      description: 'Time tracked on it, finished entries only; a time on several routines is shared equally between them.',
      select: { timeEntries: { where: { timeEntry: { duration: { not: null } } }, select: { timeEntry: { select: { duration: true, _count: { select: { routines: true } } } } } } },
      resolve: (routine) => Math.round(sumOf(routine.timeEntries, ({ timeEntry }) => (timeEntry.duration ?? 0) / Math.max(1, timeEntry._count.routines))),
    }),
  }),
});


/** Description of the exceptions given with a routine. */
const ROUTINE_EXCEPTIONS_INPUT =
  'Its own exceptions in the common shape ([{ date, to?, kind, startDate?, times, … }], as the field exceptions gives them; a sub-routine inheriting its parent\'s, EXCEPTIONS, adds them to its parent\'s and keeps inheriting them); omitted: kept. Its occurrences « supprimées » (NONE) given replace those it has (a new routine, a copy, takes them); its occurrences « annulées » and « modifiées » (other times) of a day or a period written from the list of its exceptions replace those of the same day or period; those moved, merged or kept apart are written by their own actions (moveRoutineOccurrence, changeRoutineOccurrence, deleteRoutineOccurrence, removeRoutineException), given back by an undo only (restoring).';

const RoutineInputType = builder.inputType('RoutineInput', {
  fields: (t) => ({
    label: t.string({ required: true }),
    description: t.string(),
    categoryIds: t.idList({ required: true }),
    priorityId: t.id({ description: 'Priority (the list of the tasks); none: none.' }),
    typeId: t.id({ description: 'Type (the list of the tasks); none: none.' }),
    parentId: t.id(),
    startDate: t.field({ type: 'Date', required: true }),
    recurrence: t.field({ type: 'JSON', required: true }),
    fromTime: t.string({ description: 'HH:MM.' }),
    slotCondition: t.field({ type: 'JSON', description: 'Following its rule: on or out of calendar schedules, in groups (and / or); null: any time.' }),
    moments: t.field({ type: 'JSON', description: 'Moments, [{ fromTime, dueTime, minutes, duration?, optional, onWeekdays? }]: their range (start, end time, its length in minutes, over several days too), their « Durée » (`duration`: the time doing it takes, in minutes, within the range) and the weekdays they start on within each occurrence when the occurrences can fall on several weekdays (`onWeekdays`, 1 Monday to 7; none: every day; none of them in an occurrence: not possible in it, except an occurrence moved, which keeps the moments possible on its day of origin).' }),
    cases: t.field({ type: 'JSON', description: 'Cases (days and times of the day); empty: the repetition.' }),
    reminders: t.field({ type: [ReminderInput] }),
    deadTimes: t.field({ type: [DeadTimeInput], required: true, description: '« Temps morts », 20 at most; required, as links: an omitted field never wipes them.' }),
    opensOn: t.field({ type: 'JSON', description: '« Ouverture » of the occurrences of its rule: { mode: DAY | WEEKDAY | WEEK | BEFORE, … }; null: none.' }),
    dueTime: t.string({ description: 'HH:MM.' }),
    ...locationInputFields(t),
    links: t.field({ type: [ItemLinkInput], required: true, description: '20 at most, http or https; required, as relatedIds: an omitted field never wipes them.' }),
    ...linkedDocumentsInputFields(t, 'none: none'),
    ...travelInputFields(t, 'none: 0'),
    projectId: t.id(),
    assigneeIds: t.idList({ required: true }),
    beneficiaryIds: t.idList({ description: 'Contributors it is for; none: none.' }),
    beneficiaryRelationIds: t.idList({ description: 'Relations it is for; none: none.' }),
    requiredIds: t.idList({ required: true }),
    relatedIds: t.idList({ required: true, description: '« Relative à »: routines related to it (same project tree).' }),
    inheritedFields: t.field({
      type: [RoutineInheritableFieldEnum],
      description: 'Under a parent: the fields it inherits, live (their values given are not used, its project is its parent’s). Omitted: none for a new routine, unchanged for an update.',
    }),
    exceptions: t.field({ type: 'JSON', description: ROUTINE_EXCEPTIONS_INPUT }),
  }),
});

/**
 * Inheritance changes of one routine.
 * @param {InputFields} t Field builder.
 * @returns {object} Fields.
 */
const routineInheritanceFields = (t: InputFields) => ({
  inherit: t.field({ type: [RoutineInheritableFieldEnum], description: 'Fields made inherited from its parent again (« Rétablir l’héritage »); a sub-routine only.' }),
  clear: t.field({ type: [RoutineInheritableFieldEnum], description: 'Fields emptied on purpose (« Vider »; START_DATE and RECURRENCE refused). A field given a value becomes its own.' }),
});

/**
 * Changes of the times and repetition of a routine, for one routine and for several (omitted fields unchanged).
 * @param {InputFields} t Field builder.
 * @returns {object} Fields.
 */
const repetitionChangeFields = (t: InputFields) => ({
  fromTime: t.string({ description: 'HH:MM; null: no limit.' }),
  dueTime: t.string({ description: 'HH:MM; null: no limit.' }),
  startDate: t.field({ type: 'Date' }),
  recurrence: t.field({ type: 'JSON' }),
  cases: t.field({ type: 'JSON', description: 'Cases (with recurrence: its whole repetition); empty: its rule.' }),
  moments: t.field({ type: 'JSON', description: 'Times of the day following its rule.' }),
  slotCondition: t.field({ type: 'JSON', description: 'On or out of calendar schedules, following its rule; null: any time.' }),
});

/** Description of the exceptions restored with a save of a routine. */
const RESTORED_EXCEPTIONS_DESCRIPTION =
  'Keys of exceptions (occurrences moved, cancelled) restored with the save (`removeRoutineException`): a day of the rule (YYYY-MM-DD), or a period « first/last » removed whole; all or nothing: a refusal or a failure restores none and saves nothing.';

const RoutinePatch = builder.inputType('RoutinePatch', {
  description: 'Changes of a routine (omitted fields unchanged).',
  fields: (t) => ({
    label: t.string(),
    description: t.string({ description: 'Empty: none.' }),
    links: t.field({ type: [ItemLinkInput], description: '20 at most, http or https.' }),
    deadTimes: t.field({ type: [DeadTimeInput], description: '« Temps morts », 20 at most.' }),
    libraryDocumentIds: t.idList({ description: 'Documents of the library linked.' }),
    projectResourceIds: t.idList({ description: 'Documents of its project tree linked.' }),
    categoryIds: t.idList(),
    priorityId: t.id({ description: 'Null: none.' }),
    typeId: t.id({ description: 'Null: none.' }),
    parentId: t.id({ description: 'Null: top level.' }),
    assigneeIds: t.idList(),
    beneficiaryIds: t.idList(),
    beneficiaryRelationIds: t.idList(),
    requiredIds: t.idList(),
    relatedIds: t.idList(),
    projectId: t.id({ description: 'Null: none.' }),
    ...locationInputFields(t, 'Null: none (its point too).'),
    ...travelInputFields(t, 'omitted: unchanged'),
    reminders: t.field({ type: [ReminderInput], description: 'Minutes (24 hours at most) before the lowest date and time of an occurrence, or a time of its first day.' }),
    opensOn: t.field({ type: 'JSON', description: '« Ouverture »: { mode: DAY | WEEKDAY | WEEK | BEFORE, … }; null: none.' }),
    ...repetitionChangeFields(t),
    exceptions: t.field({ type: 'JSON', description: ROUTINE_EXCEPTIONS_INPUT }),
    ...routineInheritanceFields(t),
  }),
});

/** Outcome of a patch of a routine: the links it removed, and the routine with its sub-routines (those following it) as saved. */
const RoutinePatchResult = builder.objectRef<{ removedLinks: number; ids: string[] }>('RoutinePatchResult').implement({
  description: 'Outcome of a save or a patch of a routine: the links removed, the routine and its sub-routines as saved.',
  fields: (t) => ({
    removedLinks: t.exposeInt('removedLinks', { description: 'Links removed because they left the project tree.' }),
    routines: t.prismaField({
      type: ['Routine'],
      description: 'The routine and its sub-routines (their inherited values follow it), as saved.',
      resolve: (query, result) => prisma.routine.findMany({ ...query, where: { id: { in: result.ids } }, orderBy: BY_POSITION }),
    }),
  }),
});

/**
 * Outcome of a save or a patch of a routine: the links it removed, the routine and its sub-routines.
 * @param {string} id Routine saved.
 * @param {number} removedLinks Links removed because they left the project tree.
 * @returns {Promise<{ removedLinks: number, ids: string[] }>} Outcome.
 */
const routineSaved = async (id: string, removedLinks: number): Promise<{ removedLinks: number; ids: string[] }> => ({ removedLinks, ids: await subtreeIds('routine', id) });

const RoutineSlotTickInput = builder.inputType('RoutineSlotTick', {
  description: 'A time of the day of a routine ticked again at the time it was done (the undo of an untick).',
  fields: (t) => ({
    id: t.id({ required: true }),
    slot: t.int({ required: true, description: 'Time of the day (index).' }),
    doneAt: t.field({ type: 'DateTime', required: true }),
  }),
});

const RoutineBulkChangesInput = builder.inputType('RoutineBulkChanges', {
  description: 'Same changes for several routines (omitted fields unchanged; null clears projectId, parentId, priorityId and typeId).',
  fields: (t) => ({
    addCategoryIds: t.idList(),
    removeCategoryIds: t.idList(),
    addAssigneeIds: t.idList(),
    removeAssigneeIds: t.idList(),
    addRequiredIds: t.idList(),
    removeRequiredIds: t.idList(),
    addRelatedIds: t.idList({ description: '« Relative à » added (never to itself).' }),
    removeRelatedIds: t.idList(),
    projectId: t.id(),
    parentId: t.id({ description: 'Parent routine of each (put under it as its sub-routines); null: top-level.' }),
    priorityId: t.id(),
    typeId: t.id(),
    ...repetitionChangeFields(t),
    opensOn: t.field({ type: 'JSON', description: '« Ouverture » of its rule; null: none.' }),
    inheritFields: t.field({ type: [RoutineInheritableFieldEnum], description: 'Fields made inherited from their parent again (« Rétablir l’héritage »); routines without parent unchanged.' }),
    clearFields: t.field({ type: [RoutineInheritableFieldEnum], description: 'Fields emptied on purpose (« Vider »; START_DATE and RECURRENCE refused). A field given a value becomes their own.' }),
  }),
});

/**
 * Optional id or null.
 * @param {string | null | undefined} id GraphQL id.
 * @returns {string | null} Id.
 */
const idOrNull = (id: string | null | undefined) => id ?? null;

/**
 * Routine input with omitted optional fields as null.
 * @param {typeof RoutineInputType.$inferInput} input GraphQL input.
 * @returns {RoutineInput} Service input.
 */
const routineInput = (input: typeof RoutineInputType.$inferInput): RoutineInput => ({
  label: input.label,
  description: input.description ?? null,
  categoryIds: input.categoryIds,
  priorityId: idOrNull(input.priorityId),
  typeId: idOrNull(input.typeId),
  parentId: idOrNull(input.parentId),
  startDate: input.startDate,
  recurrence: input.recurrence as RoutineInput['recurrence'],
  fromTime: input.fromTime ?? null,
  scheduleId: null,
  scheduleAnchor: null,
  scheduleIds: [],
  excludedScheduleIds: [],
  slotCondition: (input.slotCondition ?? null) as RoutineInput['slotCondition'],
  moments: (input.moments ?? []) as RoutineInput['moments'],
  reminders: input.reminders ?? [],
  deadTimes: input.deadTimes,
  opensOn: (input.opensOn ?? null) as RoutineInput['opensOn'],
  cases: (input.cases ?? []) as RoutineInput['cases'],
  dueTime: input.dueTime ?? null,
  ...locatedInput(input),
  links: input.links,
  libraryDocumentIds: input.libraryDocumentIds ?? [],
  projectResourceIds: input.projectResourceIds ?? [],
  projectId: idOrNull(input.projectId),
  assigneeIds: input.assigneeIds,
  beneficiaryIds: input.beneficiaryIds ?? [],
  beneficiaryRelationIds: input.beneficiaryRelationIds ?? [],
  requiredIds: input.requiredIds,
  relatedIds: input.relatedIds,
  inheritedFields: input.inheritedFields ?? undefined,
  exceptions: (input.exceptions ?? undefined) as RoutineInput['exceptions'],
});

/** Occurrence of a routine on a day, with its times of the day. */
interface OccurrenceState {
  routineId: string;
  /** Day that identifies it: its due day, or the day of its rule when moved and kept apart. */
  date: string;
  /** Real due day: the last day of it that its condition allows a moment on. */
  dueDate: string;
  /** Due day by its rule (or the day it was moved to), before its condition moves it back. */
  ruleDueDate: string;
  /** First day it can be done (its due day for a single day). */
  startDate: string;
  /** Last day it can be done on: its due day, or the day the last window of its moments ends (a night: the day after). */
  lastDate: string;
  /** Instant it is late from (`occurrenceEndOf`): the end of its last window allowed, else the midnight after its real due day. */
  lateFrom: Date;
  /** Day it shows on: its due day once past, today while it runs, its first day before. */
  shownDate: string;
  movedFrom: string | null;
  /** Cancelled (an exception without a day): shown struck through. */
  cancelled: boolean;
  /** « Motif » of the exception it follows; null: none. */
  reason: string | null;
  /** Of an archived routine: an occurrence before its archiving, read only. */
  archived: boolean;
  slots: SlotState[];
  /** Open several days, in a period: its times of the day as each of its days within the period allows them (read only when asked). */
  days: () => OccurrenceDay[];
}

/** A day of an occurrence open several days: its times of the day as that day allows them (`slotsOnDay`). */
interface OccurrenceDay {
  date: string;
  slots: SlotState[];
}

const OccurrenceDayRef = builder.objectRef<OccurrenceDay>('RoutineOccurrenceDay').implement({
  description: 'A day of an occurrence open several days, with its times of the day as that day allows them.',
  fields: (t) => ({
    date: t.field({ type: 'Date', resolve: (day) => parseDay(day.date) }),
    slots: t.field({ type: [RoutineSlotRef], description: 'Its times of the day, their windows those of that day (none: not that day; done: as the occurrence has them).', resolve: (day) => day.slots }),
  }),
});

const RoutineOccurrenceRef = builder.objectRef<OccurrenceState>('RoutineOccurrence').implement({
  description: 'Occurrence of a routine on a day (for the calendar).',
  fields: (t) => ({
    routineId: t.exposeID('routineId'),
    date: t.field({
      type: 'Date',
      description: 'Day that identifies it (its ticks, comments, checklist, links with events, the changes of it): its due day, or the day of its rule when moved onto a day that has its own and kept apart.',
      resolve: (occurrence) => parseDay(occurrence.date),
    }),
    dueDate: t.field({ type: 'Date', description: 'Real due day: the last day of it that its condition allows a moment on (its last day when that day does).', resolve: (occurrence) => parseDay(occurrence.dueDate) }),
    ruleDueDate: t.field({ type: 'Date', description: 'Due day by its rule (or the day it was moved to), before its condition moves it back: the day an undo of a move goes back to.', resolve: (occurrence) => parseDay(occurrence.ruleDueDate) }),
    startDate: t.field({ type: 'Date', description: 'First day it can be done.', resolve: (occurrence) => parseDay(occurrence.startDate) }),
    lateFrom: t.field({
      type: 'DateTime',
      description: 'Instant it is late from (Paris time): the midnight after its real due day, or the end of the last window of its moments started on its due day (a night due Monday: Tuesday 06:00).',
      resolve: (occurrence) => occurrence.lateFrom,
    }),
    lastDate: t.field({
      type: 'Date',
      description: 'Last day it can be done on: its due day, or the day the last window of one of its moments started on its due day ends (a night due Monday: Tuesday); listed on those days with the end of its windows.',
      resolve: (occurrence) => parseDay(occurrence.lastDate),
    }),
    shownDate: t.field({ type: 'Date', description: 'Day it shows on: its due day once past, today while it runs, its first day before.', resolve: (occurrence) => parseDay(occurrence.shownDate) }),
    movedFrom: t.field({ type: 'Date', nullable: true, description: 'Day of the rule it was moved from (an exception).', resolve: (occurrence) => parseOptionalDay(occurrence.movedFrom) }),
    cancelled: t.exposeBoolean('cancelled', { description: 'Cancelled (an exception without a day): shown struck through, read only, given back by removing its exception.' }),
    reason: t.exposeString('reason', { nullable: true, description: '« Motif » of the exception it follows (cancelled: shown with it, struck through); null: none.' }),
    archived: t.exposeBoolean('archived', { description: 'Of an archived routine (an occurrence due before the day it was archived): read only.' }),
    slots: t.field({ type: [RoutineSlotRef], resolve: (occurrence) => occurrence.slots }),
    days: t.field({
      type: [OccurrenceDayRef],
      description: 'Open several days (its first day before its real due day), neither cancelled nor read for a single day: each of its days within the period, its times of the day as that day allows them (each moment on its own days); none otherwise.',
      resolve: (occurrence) => occurrence.days(),
    }),
  }),
});

/** What becomes of an occurrence moved onto a day that has its own. */
const SameDayChoiceEnum = builder.enumType('RoutineSameDayChoice', {
  description: 'An occurrence moved onto a day that has its own: both kept apart (the moved one keeps the day of its rule as its identity), or merged into one.',
  values: { KEEP_BOTH: { description: 'Both kept, apart.' }, MERGE: { description: 'Merged into the occurrence of that day, with the ticks and comments of both.' } } as const,
});

const SAME_DAY_DESCRIPTION = 'Onto a day that has its own occurrence: KEEP_BOTH or MERGE; omitted there: CONFIRMATION_REQUIRED, extension lost.merge (the day), nothing changes.';

/** Days of a period of occurrences, at most. */
const OCCURRENCE_DAYS = 100;

/** Most days of a period the occurrences of one routine are read for (`routineOccurrenceDays`): three years. */
const OCCURRENCE_DAYS_OF_ONE = 1100;

builder.prismaObject('RoutineCheck', {
  description: 'Time of the day of a routine ticked as done, for an occurrence.',
  fields: (t) => ({
    routineId: t.exposeID('routineId'),
    date: t.expose('date', { type: 'Date', description: 'Day of the occurrence.' }),
    slot: t.exposeInt('slot', { description: 'Time of the day ticked (its index in the times of that day).' }),
    doneAt: t.expose('doneAt', { type: 'DateTime', description: 'When it was ticked.' }),
    fromTime: t.string({
      nullable: true,
      description: 'Start of the time of the day ticked (as the routine is now).',
      select: { routine: { select: TIMING } },
      resolve: async (check, _args, ctx) => routines.slotsOf(check.routine, formatDay(check.date), await slotsOf(ctx))[check.slot]?.fromTime ?? null,
    }),
    dueTime: t.string({
      nullable: true,
      description: 'End of the time of the day ticked (as the routine is now).',
      select: { routine: { select: TIMING } },
      resolve: async (check, _args, ctx) => routines.slotsOf(check.routine, formatDay(check.date), await slotsOf(ctx))[check.slot]?.dueTime ?? null,
    }),
  }),
});

builder.queryFields((t) => ({
  routines: t.prismaField({
    type: ['Routine'],
    description: 'Every routine, archived ones included, in manual order.',
    resolve: (query) => prisma.routine.findMany({ ...query, orderBy: BY_POSITION }),
  }),
  routineOccurrences: t.field({
    type: [RoutineOccurrenceRef],
    description: `Occurrences of the routines in a period, drafts aside (both days included, ${OCCURRENCE_DAYS} days at most), with their times of the day ticked (and when): the cancelled ones too (flagged), and those of the archived routines due before their archiving (flagged). With doneInPeriod, also those outside the period with a time of the day done (ticked at) within it, in Paris; with dayList on a single day, their times of the day are kept to the hours their condition allows that day (those without any, not ticked, with no window: neither listed nor counted that day).`,
    args: {
      from: t.arg({ type: 'Date', required: true }),
      to: t.arg({ type: 'Date', required: true }),
      doneInPeriod: t.arg.boolean({ description: 'Also the occurrences outside the period with a time of the day done (ticked at) on one of its days, in Paris: a time of the day done shows on the day it was done (the agenda, « Ma journée », the badge of the menu).' }),
      dayList: t.arg.boolean({ description: 'The list of a single day (« Ma journée », the badge of the menu, the states of the parents; ignored unless from = to): the occurrences with a time of the day done that day too (as doneInPeriod), the times of the day of each occurrence those that day allows, without its days.' }),
    },
    resolve: async (_root, { from, to, doneInPeriod, dayList }, ctx) => {
      if (to < from || daysBetween(from, to) >= OCCURRENCE_DAYS) throw clientError('BAD_USER_INPUT', `Période de ${OCCURRENCE_DAYS} jours au plus.`);
      const list = await prisma.routine.findMany({
        // Archived ones: their occurrences started before their archiving, which may be due up to a year
        // and a little after it (« Ouverture » up to 366 days before).
        where: { ...NOT_DRAFT, OR: [{ archivedAt: null }, { archivedAt: { gte: parseDay(addDays(from, -400)) } }] },
        select: { ...TIMING, checks: { where: { date: { gte: parseDay(from), lte: parseDay(to) } }, select: { date: true, slot: true, doneAt: true } } },
      });
      const context = await slotsOf(ctx);
      const today = parisToday();
      // The list of a day: the times of the day that day allows.
      const listDay = dayList && from === to ? from : null;
      // Done within the period (Paris days): the occurrences of those ticks, wherever they are (the list of a day too).
      const doneIn = doneInPeriod || listDay
        ? await prisma.routineCheck.findMany({ where: { doneAt: { gte: parisInstant(from), lt: parisInstant(addDays(to, 1)) } }, select: { routineId: true, date: true } })
        : [];
      const found = list.map((routine) => {
        const spans = occurrences.occurrenceSpansBetween(routine, from, to, context, true);
        const known = new Set(spans.map((span) => span.date));
        for (const check of doneIn) {
          const date = formatDay(check.date);
          if (check.routineId !== routine.id || known.has(date)) continue;
          known.add(date);
          const span = routines.occurrenceOn(routine, date, context);
          if (span) spans.push(span);
        }
        return { routine, spans };
      });
      // Occurrences kept apart are identified by the day of their rule, maybe out of the period: their ticks too.
      // `ORDO_DEBUG_TIMING=1`: the time spent on the end of each occurrence, logged once per request.
      const timing = env.ORDO_DEBUG_TIMING ? { ms: 0, calls: 0 } : null;
      const outside = found.flatMap(({ routine, spans }) => spans.filter((span) => span.date < from || span.date > to).map((span) => ({ routineId: routine.id, date: parseDay(span.date) })));
      const more = outside.length ? await prisma.routineCheck.findMany({ where: { OR: outside }, select: { routineId: true, date: true, slot: true, doneAt: true } }) : [];
      const result = found.flatMap(({ routine, spans }) => {
        // Its exceptions as it goes (its parent's when it inherits them).
        const exceptions = occurrences.liveExceptions(occurrences.occurrenceTiming(routine, context), context);
        // A group (sub-routines neither archived nor drafts) is never ticked: its ticks of before are not read.
        const checks = occurrences.hasSubRoutines(routine.id, context) ? [] : [...routine.checks, ...more.filter((check) => check.routineId === routine.id)];
        return spans.map((span) => {
          const { start, end, due = end, date, cancelled = false, reason = null } = span;
          const ruleDay = movedFrom(exceptions, date);
          // Its last day with a window and the instant it is late from: the end of its last window allowed.
          const started = timing ? performance.now() : 0;
          const ended = routines.occurrenceEndOf(routine, date, context, span);
          if (timing) {
            timing.ms += performance.now() - started;
            timing.calls += 1;
          }
          const ticks = new Map(checks.filter((check) => formatDay(check.date) === date).map((check) => [check.slot, check.doneAt]));
          const slots = dayTickedSlots(routine, date, ticks, context, listDay);
          /**
           * Open several days: each of its days within the period, with the times of the day it allows (read only when
           * the field is asked).
           * @returns {OccurrenceDay[]} Days.
           */
          const days = (): OccurrenceDay[] => {
            const list: OccurrenceDay[] = [];
            if (listDay || cancelled || start >= due) return list;
            for (let day = start < from ? from : start; day <= due && day <= to; day = addDays(day, 1)) list.push({ date: day, slots: routines.slotsOnDay(routine, date, day, slots, context) });
            return list;
          };
          return {
            routineId: routine.id,
            date,
            dueDate: due,
            ruleDueDate: end,
            startDate: start,
            lastDate: ended.last,
            lateFrom: ended.lateFrom,
            shownDate: routines.shownDay({ start, end: due }, today),
            movedFrom: ruleDay !== end ? ruleDay : null,
            cancelled,
            reason,
            archived: routine.archivedAt !== null,
            slots,
            days,
          };
        });
      });
      if (timing) console.info(`routineOccurrences ${from}…${to}: end of ${timing.calls} occurrences in ${timing.ms.toFixed(1)} ms.`);
      return result;
    },
  }),
  routineOccurrenceDays: t.field({
    type: ['Date'],
    description: `Days that identify the occurrences of one routine in a period (both days included, ${OCCURRENCE_DAYS_OF_ONE} days at most), in order: the occurrences a shopping list can be for.`,
    args: { routineId: t.arg.id({ required: true }), from: t.arg({ type: 'Date', required: true }), to: t.arg({ type: 'Date', required: true }) },
    resolve: async (_root, { routineId, from, to }, ctx) => {
      if (to < from || daysBetween(from, to) >= OCCURRENCE_DAYS_OF_ONE) throw clientError('BAD_USER_INPUT', `Période de ${OCCURRENCE_DAYS_OF_ONE} jours au plus.`);
      const routine = await orNotFound(prisma.routine.findUnique({ where: { id: routineId }, select: TIMING }), 'Routine');
      return routines.occurrencesBetween(routine, from, to, await slotsOf(ctx)).map((day) => parseDay(day));
    },
  }),
  routineChecks: t.prismaField({
    type: ['RoutineCheck'],
    description: 'Times of the day ticked as done, of the occurrences of a period (both days included), latest first.',
    args: { from: t.arg({ type: 'Date', required: true }), to: t.arg({ type: 'Date', required: true }) },
    resolve: (query, _root, { from, to }) =>
      prisma.routineCheck.findMany({
        ...query,
        where: { date: { gte: parseDay(from), lte: parseDay(to) } },
        orderBy: [{ date: 'desc' }, { doneAt: 'desc' }],
        take: 2000,
      }),
  }),
}));

/** What deleting an occurrence of a routine did. */
const RoutineOccurrenceDeletionRef = builder.objectRef<routines.RoutineOccurrenceDeletion>('RoutineOccurrenceDeletion').implement({
  fields: (t) => ({
    comments: t.field({ type: [CommentSnapshotRef], description: 'Comments deleted with this occurrence alone (THIS), for an undo.', resolve: (deletion) => deletion.comments }),
  }),
});

const RoutineOccurrenceChangedRef = builder.objectRef<routines.RoutineOccurrenceChanged>('RoutineOccurrenceChanged').implement({
  description: 'Occurrence of the time of the day changed from the calendar, as it is now: what its panel follows.',
  fields: (t) => ({
    date: t.field({ type: 'Date', description: 'Day that identifies its occurrence now (its new day, or the day of its rule when kept apart).', resolve: (changed) => parseDay(changed.date) }),
    slot: t.exposeInt('slot', { nullable: true, description: 'Its rank in that occurrence (another case due on its new day may come first); null: not one of it (merged into another occurrence): nothing to follow.' }),
  }),
});

builder.mutationFields((t) => ({
  createRoutine: t.prismaField({
    type: 'Routine',
    description: 'Creates a routine; a copy (copyOf) leaves out the former links of the routine copied out of its project tree; gives it back as saved.',
    args: { input: t.arg({ type: RoutineInputType, required: true }), copyOf: t.arg.id({ description: 'Routine the new one is a copy of.' }), draft: t.arg.boolean({ description: NEW_DRAFT_DESCRIPTION }) },
    resolve: (query, _root, { input, copyOf, draft }) => reloaded(prisma.routine, query, routines.createRoutine(routineInput(input), idOrNull(copyOf), draft ?? false)),
  }),
  convertTaskToRoutine: t.prismaField({
    type: 'Routine',
    description:
      'Turns a task (not archived, without sub-tasks) into a routine repeated every day: the task is deleted, what both have moves to the routine; gives the routine back as saved. Unconfirmed: CONFIRMATION_REQUIRED, extension `lost` (what is lost, by kind), nothing changed.',
    args: { id: t.arg.id({ required: true }), confirm: t.arg.boolean({ description: 'What is lost is confirmed.' }) },
    resolve: async (query, _root, { id, confirm }) => reloaded(prisma.routine, query, { id: await convertTaskToRoutine(id, confirm ?? false) }),
  }),
  convertRoutineToTask: t.prismaField({
    type: 'Task',
    description:
      'Turns a routine (not archived, without sub-routines) into a task, dated by its current occurrence: the routine is deleted, what both have moves to the task; gives the task back as saved. Unconfirmed: CONFIRMATION_REQUIRED, extension `lost` (what is lost, by kind), nothing changed.',
    args: { id: t.arg.id({ required: true }), confirm: t.arg.boolean({ description: 'What is lost is confirmed.' }) },
    resolve: async (query, _root, { id, confirm }) => reloaded(prisma.task, query, { id: await convertRoutineToTask(id, confirm ?? false) }),
  }),
  copySubRoutines: t.prismaField({
    type: ['Routine'],
    description: 'Copies the sub-routines of a routine under its copy (theirs too); gives the copies as saved, each after its parent.',
    args: { fromId: t.arg.id({ required: true }), toId: t.arg.id({ required: true }) },
    resolve: (query, _root, { fromId, toId }) => reloadedAll(prisma.routine, query, routines.copySubRoutines(fromId, toId)),
  }),
  updateRoutine: t.field({
    type: RoutinePatchResult,
    description: 'Saves a routine; moved to another project tree, it loses its links out of it (told back). Gives back the routine and its sub-routines as saved.',
    args: {
      id: t.arg.id({ required: true }),
      input: t.arg({ type: RoutineInputType, required: true }),
      restoring: t.arg.boolean({ description: 'Undo: archived values and hourless « avant » reminders given back are accepted, links out of the tree it moves back to are dropped; every other check is made.' }),
      confirmLoss: t.arg.boolean({ description: CONFIRM_LOSS_DESCRIPTION }),
      restoredExceptions: t.arg({ type: ['String'], description: RESTORED_EXCEPTIONS_DESCRIPTION }),
      draftByCascade: t.arg.boolean({ description: UNDONE_DRAFT_BY_CASCADE_DESCRIPTION }),
    },
    resolve: async (_root, { id, input, restoring, confirmLoss, restoredExceptions, draftByCascade }) => {
      // An undo puts back what was there: nothing asked.
      const removed = await routines.withRestoredExceptions(id, restoredExceptions ?? [], () =>
        routines.updateRoutine(id, routineInput(input), { restoring: restoring ?? false, confirmLoss: restoring ? undefined : (confirmLoss ?? false), draftByCascade: draftByCascade ?? false }),
      );
      return routineSaved(id, removed);
    },
  }),
  patchRoutine: t.field({
    type: RoutinePatchResult,
    description:
      'Changes some fields of a routine (its panel, inline edits): only what they touch is read again, checked and written; moved to another project tree, it loses its links out of it (told back). Gives back the routine and its sub-routines as saved.',
    args: {
      id: t.arg.id({ required: true }),
      input: t.arg({ type: RoutinePatch, required: true }),
      confirmLoss: t.arg.boolean({ description: CONFIRM_LOSS_DESCRIPTION }),
      restoredExceptions: t.arg({ type: ['String'], description: RESTORED_EXCEPTIONS_DESCRIPTION }),
    },
    resolve: async (_root, { id, input, confirmLoss, restoredExceptions }) => {
      const changes: Partial<RoutineInput> = {};
      if (input.label !== undefined && input.label !== null) changes.label = input.label;
      if (input.description !== undefined) changes.description = input.description || null;
      if (input.links) changes.links = input.links;
      if (input.deadTimes) changes.deadTimes = input.deadTimes;
      if (input.libraryDocumentIds) changes.libraryDocumentIds = input.libraryDocumentIds;
      if (input.projectResourceIds) changes.projectResourceIds = input.projectResourceIds;
      if (input.categoryIds) changes.categoryIds = input.categoryIds;
      if (input.priorityId !== undefined) changes.priorityId = idOrNull(input.priorityId);
      if (input.typeId !== undefined) changes.typeId = idOrNull(input.typeId);
      if (input.parentId !== undefined) changes.parentId = idOrNull(input.parentId);
      if (input.assigneeIds) changes.assigneeIds = input.assigneeIds;
      if (input.beneficiaryIds) changes.beneficiaryIds = input.beneficiaryIds;
      if (input.beneficiaryRelationIds) changes.beneficiaryRelationIds = input.beneficiaryRelationIds;
      if (input.requiredIds) changes.requiredIds = input.requiredIds;
      if (input.relatedIds) changes.relatedIds = input.relatedIds;
      if (input.projectId !== undefined) changes.projectId = idOrNull(input.projectId);
      Object.assign(changes, locatedChanges(input));
      if (input.reminders) changes.reminders = input.reminders;
      if (input.opensOn !== undefined) changes.opensOn = (input.opensOn ?? null) as RoutineInput['opensOn'];
      // A repetition of its own: it no longer follows its cases.
      if (input.recurrence !== undefined && input.recurrence !== null) Object.assign(changes, { cases: [] });
      // Times of its own: a single moment.
      if (input.fromTime !== undefined || input.dueTime !== undefined) {
        const current = await routines.momentOf(id);
        changes.moments = [
          { fromTime: input.fromTime !== undefined ? (input.fromTime ?? null) : current.fromTime, dueTime: input.dueTime !== undefined ? (input.dueTime ?? null) : current.dueTime, optional: false },
        ];
      }
      if (input.startDate) changes.startDate = input.startDate;
      if (input.recurrence !== undefined && input.recurrence !== null) changes.recurrence = input.recurrence as RoutineInput['recurrence'];
      // Its whole repetition: its cases (none: its rule), moments and condition.
      if (input.cases !== undefined && input.cases !== null) changes.cases = input.cases as RoutineInput['cases'];
      if (input.moments !== undefined && input.moments !== null) changes.moments = input.moments as RoutineInput['moments'];
      if (input.slotCondition !== undefined) changes.slotCondition = (input.slotCondition ?? null) as RoutineInput['slotCondition'];
      if (input.exceptions !== undefined && input.exceptions !== null) changes.exceptions = input.exceptions as RoutineInput['exceptions'];
      const removed = await routines.withRestoredExceptions(id, restoredExceptions ?? [], () => routines.patchRoutine(id, changes, { confirmLoss: confirmLoss ?? false, inherit: input.inherit, clear: input.clear }));
      return routineSaved(id, removed);
    },
  }),
  moveRoutine: t.prismaField({
    type: 'Routine',
    description:
      'Places a routine before another one in the global manual order (at the end when beforeId is null), and under parentId when given (null: top level; omitted: parent unchanged); categoryIds, when given, become its categories. A new parent that makes occurrences with comments disappear (its « quand » inherited) asks confirmLoss: CONFIRMATION_REQUIRED, nothing moved. Gives it back as saved.',
    args: { id: t.arg.id({ required: true }), beforeId: t.arg.id(), parentId: t.arg.id(), categoryIds: t.arg.idList(), confirmLoss: t.arg.boolean({ description: CONFIRM_LOSS_DESCRIPTION }) },
    resolve: async (query, _root, { id, beforeId, parentId, categoryIds, confirmLoss }) => {
      await routines.moveRoutine(id, beforeId ?? null, parentId, categoryIds || null, confirmLoss ?? false);
      return reloaded(prisma.routine, query, { id });
    },
  }),
  bulkUpdateRoutines: t.field({
    type: RemovedLinksResult,
    description: 'Applies the same changes to several routines; those moved to another project tree lose their links out of it (told back).',
    args: { ids: t.arg.idList({ required: true }), changes: t.arg({ type: RoutineBulkChangesInput, required: true }), confirmLoss: t.arg.boolean({ description: CONFIRM_LOSS_DESCRIPTION }) },
    resolve: (_root, { ids, changes, confirmLoss }) => {
      const list = (value: string[] | null | undefined) => value ?? undefined;
      return removedLinks(routines.bulkUpdateRoutines(ids, {
        addCategoryIds: list(changes.addCategoryIds),
        removeCategoryIds: list(changes.removeCategoryIds),
        addAssigneeIds: list(changes.addAssigneeIds),
        removeAssigneeIds: list(changes.removeAssigneeIds),
        addRequiredIds: list(changes.addRequiredIds),
        removeRequiredIds: list(changes.removeRequiredIds),
        addRelatedIds: list(changes.addRelatedIds),
        removeRelatedIds: list(changes.removeRelatedIds),
        projectId: changes.projectId === undefined ? undefined : idOrNull(changes.projectId),
        parentId: changes.parentId === undefined ? undefined : idOrNull(changes.parentId),
        priorityId: changes.priorityId === undefined ? undefined : idOrNull(changes.priorityId),
        typeId: changes.typeId === undefined ? undefined : idOrNull(changes.typeId),
        fromTime: changes.fromTime,
        dueTime: changes.dueTime,
        startDate: changes.startDate ?? undefined,
        recurrence: changes.recurrence ?? undefined,
        cases: changes.cases ?? undefined,
        moments: changes.moments ?? undefined,
        slotCondition: changes.slotCondition === undefined ? undefined : (changes.slotCondition ?? null),
        opensOn: changes.opensOn === undefined ? undefined : (changes.opensOn ?? null),
        inheritFields: changes.inheritFields ?? undefined,
        clearFields: changes.clearFields ?? undefined,
      }, confirmLoss ?? false));
    },
  }),
  bulkSetRoutinesArchived: t.int({
    description: 'Archiving cascades to sub-routines; restoring restores those archived along and the archived parents. Returns how many of those given changed.',
    args: { ids: t.arg.idList({ required: true }), archived: t.arg.boolean({ required: true }) },
    resolve: (_root, { ids, archived }) => routines.bulkSetRoutinesArchived(ids, archived),
  }),
  bulkSetRoutinesDone: t.int({
    description: 'Ticks or unticks the current occurrence of several routines; returns how many changed.',
    args: {
      ids: t.arg.idList({ required: true }),
      done: t.arg.boolean({ required: true }),
      doneOn: t.arg({ type: 'Date', description: 'Day they were done (ticking): each time of the day at its scheduled time that day (« jusqu’à », else « dès »; without any, now today, noon another day; never later than now). Now by default.' }),
      dates: t.arg({ type: ['Date'], description: 'Occurrence of each routine, in the order of ids (the day that identifies it: the one shown, the one an undo puts back); by default the current one of each.' }),
      ticks: t.arg({
        type: [RoutineSlotTickInput],
        description: 'Ticking: only these times of the day, each at the time it was done (the undo of an untick gives back those it unticked); by default every one of each occurrence.',
      }),
    },
    resolve: (_root, { ids, done, doneOn, dates, ticks }) => routines.bulkSetRoutinesDone(ids, done, doneOn ?? null, dates ?? null, ticks ?? null),
  }),
  bulkDeleteRoutines: t.int({
    description: 'Deletes routines with their sub-routines, or alone (their sub-routines move up a level); returns how many of those given were deleted.',
    args: {
      ids: t.arg.idList({ required: true }),
      deleteSubRoutines: t.arg.boolean({ required: true, description: 'false moves unselected sub-routines up.' }),
    },
    resolve: (_root, { ids, deleteSubRoutines }) => routines.bulkDeleteRoutines(ids, deleteSubRoutines),
  }),
  moveRoutineOccurrence: t.field({
    type: 'Date',
    description:
      'Moves an occurrence (date: the day that identifies it) to another day (postponed or brought forward) and / or other times ([{ fromTime, dueTime, at? } | null] by time of the day, at: the start of its block placed by hand in the calendar; null: those of its rule; none: those it had); back to its own day and times, the exception is removed. Returns the day that identifies it now (its new day, or the day of its rule when kept apart).',
    args: {
      id: t.arg.id({ required: true }),
      date: t.arg({ type: 'Date', required: true }),
      to: t.arg({ type: 'Date', required: true }),
      times: t.arg({ type: 'JSON' }),
      sameDay: t.arg({ type: SameDayChoiceEnum, description: SAME_DAY_DESCRIPTION }),
    },
    resolve: async (_root, { id, date, to, times, sameDay }) =>
      parseDay(await routines.moveRoutineOccurrence(id, date, to, times === undefined || times === null ? undefined : (times as RoutineMoveTimes), sameDay ?? undefined)),
  }),
  changeRoutineOccurrence: t.field({
    type: RoutineOccurrenceChangedRef,
    description:
      'Changes the day and the times of one time of the day of an occurrence (date: the day that identifies it): this one (an exception), it and the following ones, or all. This one onto a day that has its own occurrence: sameDay. Returns the occurrence of that time of the day now: the day that identifies it and its rank there.',
    args: {
      id: t.arg.id({ required: true }),
      date: t.arg({ type: 'Date', required: true }),
      scope: t.arg({ type: EventScope, required: true }),
      to: t.arg({ type: 'Date', required: true }),
      slot: t.arg.int({ required: true }),
      fromTime: t.arg.string(),
      dueTime: t.arg.string(),
      at: t.arg.string({ description: 'THIS only: start of its block placed by hand in its range (HH:MM), the range kept; none: chained with the others.' }),
      confirmLoss: t.arg.boolean({ description: CONFIRM_LOSS_DESCRIPTION }),
      sameDay: t.arg({ type: SameDayChoiceEnum, description: SAME_DAY_DESCRIPTION }),
      movedRule: t.arg({ type: 'JSON', description: MOVED_RULE_DESCRIPTION }),
    },
    resolve: async (_root, { id, date, scope, to, slot, fromTime, dueTime, at, confirmLoss, sameDay, movedRule }) =>
      routines.changeRoutineOccurrence(id, date, scope, to, slot, { fromTime: fromTime ?? null, dueTime: dueTime ?? null, at: at ?? null }, confirmLoss ?? false, sameDay ?? undefined, chosenRule(movedRule)),
  }),
  deleteRoutineOccurrence: t.field({
    type: RoutineOccurrenceDeletionRef,
    description:
      'Cancels an occurrence (THIS: an exception, struck through) or deletes it and the following ones (FOLLOWING, refused when nothing comes before: the routine itself is deleted), with their comments; gives the comments deleted with THIS, for an undo.',
    args: { id: t.arg.id({ required: true }), date: t.arg({ type: 'Date', required: true }), scope: t.arg({ type: EventScope, required: true }) },
    resolve: async (_root, { id, date, scope }) => {
      if (scope === 'ALL') throw clientError('BAD_USER_INPUT', 'Supprimez la routine elle-même.');
      return routines.deleteRoutineOccurrence(id, date, scope);
    },
  }),
  removeRoutineException: t.prismaField({
    type: 'Routine',
    description:
      'Removes an exception: the occurrence goes back to its own day; after its deletion (undo), with the comments deleted with it; undoing a cancel or a merge (undo), as it was before. Gives the routine back as saved.',
    args: {
      id: t.arg.id({ required: true }),
      from: t.arg({ type: 'Date', required: true }),
      comments: t.arg({ type: [CommentSnapshotInput], description: 'Comments deleted with the occurrence, given back on it.' }),
      undo: t.arg.boolean({ description: 'Undo of a cancel or a merge: the occurrence comes back with the exception it had before (moved, kept apart, other times).' }),
      to: t.arg({ type: 'Date', description: 'Last day of a period removed whole (from the list of its exceptions); omitted: the exception of that day (a day of a period stands apart from it).' }),
    },
    resolve: async (query, _root, { id, from, comments, undo, to }) => {
      await routines.removeRoutineException(id, from, comments ?? [], undo ?? false, to ?? null);
      return reloaded(prisma.routine, query, { id });
    },
  }),
  setRoutineDone: t.field({
    type: 'Date',
    description: 'Ticks or unticks an occurrence (by default the current one); returns its date.',
    args: {
      id: t.arg.id({ required: true }),
      done: t.arg.boolean({ required: true }),
      date: t.arg({ type: 'Date' }),
      slot: t.arg.int({ description: 'Time of the day (index); 0 by default.' }),
      doneAt: t.arg({ type: 'DateTime', description: 'When it was done (ticked after the fact); now by default.' }),
    },
    resolve: async (_root, { id, done, date, slot, doneAt }) => parseDay(await routines.setRoutineDone(id, done, date ?? null, slot ?? null, doneAt ?? null)),
  }),
}));
