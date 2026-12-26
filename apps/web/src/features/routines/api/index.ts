import { categoriesShownFor } from '../../categories/lib/categories';
import { routinesKey } from '../../../api/query-keys';
import { linkInputs } from '../../../lib/links';
import { untilNextParisDay } from '../../../lib/dates';
import { ancestorsOf, momentsDone, possibleSlots, storedRecurrence, byPosition, changedList, mapById, movedTo, readReminderOutputs, routineBulkDoneAt, routineBulkValues, routineFieldsGiven, subtreeOf, type DeadTime, type ItemLink, type RoutineInheritableField } from '@ordo/shared';
import { ownedFields } from '../../../components/inheritance/inheritance';
import { routineRow } from '../lib/routine-inheritance';
import { withOwnListed } from '../lib/routine-format';
import { routineTouchedKeys } from '../lib/routine-patch';
import type { Reminder, RoutineBulkChanges, RoutineException } from '@ordo/shared';
import { patchQuery, useInvalidatingMutation } from '../../../api/mutation';
import { patchedById, replacedById } from '../../../lib/sets';
import {
  readSlotCondition,
  type Recurrence,
  type RoutineInput,
  type RoutineMoveTimes,
  type RoutineOpens,
  type RoutineCaseInput,
  type RoutineSlot,
  type SlotCondition,
} from '@ordo/shared';
import { useQuery, type QueryClient, type QueryKey } from '@tanstack/react-query';
import { tasksQueryKey } from '../../tasks/api';
import { graphql } from '../../../graphql';
import type { CalendarEventScope, DeleteRoutineOccurrenceMutation, RoutineOccurrencesQuery, RoutineSameDayChoice, RoutinesDataQuery } from '../../../graphql/graphql';
import { execute } from '../../../api/graphql-client';
import { withLossConfirmation } from '../../time/components/confirm-loss';
import { withSameDayChoice } from '../components/same-day';
import { withMovedRuleChoice } from '../../../components/recurrence/ask-moved-rule';
import { timeQueryKey } from '../../time/api';
import { conversionDialog } from '../components/conversion-loss';
import type { ConversionLoss } from '@ordo/shared';

export type RoutineCategory = RoutinesDataQuery['routineCategories'][number];
export type Routine = RoutinesDataQuery['routines'][number];

export { routinesKey };

graphql(`
  fragment RoutineFields on Routine {
    id
    label
    description
    categoryIds
    priorityId
    typeId
    parentId
    startDate
    recurrence
    fromTime
    dueTime
    slotCondition
    moments
    reminders {
      ...ReminderFields
    }
    deadTimes {
      ...DeadTimeFields
    }
    savedCountdownIds
    reminderOccurrences {
      date
      dueDate
      day
      firstDay
      slots {
        slot
        fromTime
        dueTime
        endDays
      }
      openingSlots {
        slot
        fromTime
        dueTime
        endDays
      }
    }
    cases
    exceptions
    done
    hasSubRoutines
    slots {
      ...OccurrenceSlotFields
    }
    windowFrom
    windowTo
    location
    locationLat
    locationLon
    links {
      url
      label
    }
    travelBefore
    travelAfter
    projectId
    position
    archived
    draft
    draftByCascade
    assigneeIds
    beneficiaryIds
    beneficiaryRelationIds
    libraryDocumentIds
    projectResourceIds
    requiredIds
    relatedIds
    currentDate
    currentDueDate
    currentLateFrom
    currentRuleDueDate
    firstDate
    nextDate
    nextDueDate
    nextRuleDueDate
    doneDates
    lastDoneAt
    trackedSeconds
    opensOn
    inheritedFields
    inheritance {
      ...FieldOriginFields
    }
    effective {
      projectId
      assigneeIds
      beneficiaryIds
      beneficiaryRelationIds
      categoryIds
      priorityId
      slotCondition
      opensOn
      location
      locationLat
      locationLon
      startDate
      recurrence
      cases
      moments
      exceptions
    }
  }
`);

const RoutinesDataDocument = graphql(`
  query RoutinesData {
    routineCategories: categories {
      ...CategoryFields
    }
    routines {
      ...RoutineFields
    }
  }
`);

const CopySubRoutinesDocument = graphql(`
  mutation CopySubRoutines($fromId: ID!, $toId: ID!) {
    copySubRoutines(fromId: $fromId, toId: $toId) {
      id
    }
  }
`);

const ConvertTaskToRoutineDocument = graphql(`
  mutation ConvertTaskToRoutine($id: ID!, $confirm: Boolean) {
    convertTaskToRoutine(id: $id, confirm: $confirm) {
      ...RoutineFields
    }
  }
`);

const ConvertRoutineToTaskDocument = graphql(`
  mutation ConvertRoutineToTask($id: ID!, $confirm: Boolean) {
    convertRoutineToTask(id: $id, confirm: $confirm) {
      id
    }
  }
`);

const CreateRoutineDocument = graphql(`
  mutation CreateRoutine($input: RoutineInput!, $copyOf: ID, $draft: Boolean) {
    createRoutine(input: $input, copyOf: $copyOf, draft: $draft) {
      id
    }
  }
`);

const UpdateRoutineDocument = graphql(`
  mutation UpdateRoutine($id: ID!, $input: RoutineInput!, $restoring: Boolean, $confirmLoss: Boolean, $restoredExceptions: [String!], $draftByCascade: Boolean) {
    updateRoutine(id: $id, input: $input, restoring: $restoring, confirmLoss: $confirmLoss, restoredExceptions: $restoredExceptions, draftByCascade: $draftByCascade) {
      removedLinks
    }
  }
`);

const PatchRoutineDocument = graphql(`
  mutation PatchRoutine($id: ID!, $input: RoutinePatch!, $confirmLoss: Boolean, $restoredExceptions: [String!]) {
    patchRoutine(id: $id, input: $input, confirmLoss: $confirmLoss, restoredExceptions: $restoredExceptions) {
      removedLinks
      routines {
        ...RoutineFields
      }
    }
  }
`);

const MoveRoutineDocument = graphql(`
  mutation MoveRoutine($id: ID!, $beforeId: ID, $parentId: ID, $categoryIds: [ID!], $confirmLoss: Boolean) {
    moveRoutine(id: $id, beforeId: $beforeId, parentId: $parentId, categoryIds: $categoryIds, confirmLoss: $confirmLoss) {
      id
    }
  }
`);

const BulkUpdateRoutinesDocument = graphql(`
  mutation BulkUpdateRoutines($ids: [ID!]!, $changes: RoutineBulkChanges!, $confirmLoss: Boolean) {
    bulkUpdateRoutines(ids: $ids, changes: $changes, confirmLoss: $confirmLoss) {
      removedLinks
    }
  }
`);

const BulkSetRoutinesArchivedDocument = graphql(`
  mutation BulkSetRoutinesArchived($ids: [ID!]!, $archived: Boolean!) {
    bulkSetRoutinesArchived(ids: $ids, archived: $archived)
  }
`);

const BulkSetRoutinesDoneDocument = graphql(`
  mutation BulkSetRoutinesDone($ids: [ID!]!, $done: Boolean!, $doneOn: Date, $dates: [Date!], $ticks: [RoutineSlotTick!]) {
    bulkSetRoutinesDone(ids: $ids, done: $done, doneOn: $doneOn, dates: $dates, ticks: $ticks)
  }
`);

const BulkDeleteRoutinesDocument = graphql(`
  mutation BulkDeleteRoutines($ids: [ID!]!, $deleteSubRoutines: Boolean!) {
    bulkDeleteRoutines(ids: $ids, deleteSubRoutines: $deleteSubRoutines)
  }
`);

const SetRoutineDoneDocument = graphql(`
  mutation SetRoutineDone($id: ID!, $done: Boolean!, $date: Date, $slot: Int, $doneAt: DateTime) {
    setRoutineDone(id: $id, done: $done, date: $date, slot: $slot, doneAt: $doneAt)
  }
`);

const MoveRoutineOccurrenceDocument = graphql(`
  mutation MoveRoutineOccurrence($id: ID!, $date: Date!, $to: Date!, $times: JSON, $sameDay: RoutineSameDayChoice) {
    moveRoutineOccurrence(id: $id, date: $date, to: $to, times: $times, sameDay: $sameDay)
  }
`);

const ChangeRoutineOccurrenceDocument = graphql(`
  mutation ChangeRoutineOccurrence(
    $id: ID!
    $date: Date!
    $scope: CalendarEventScope!
    $to: Date!
    $slot: Int!
    $fromTime: String
    $dueTime: String
    $at: String
    $confirmLoss: Boolean
    $sameDay: RoutineSameDayChoice
    $movedRule: JSON
  ) {
    changeRoutineOccurrence(
      id: $id
      date: $date
      scope: $scope
      to: $to
      slot: $slot
      fromTime: $fromTime
      dueTime: $dueTime
      at: $at
      confirmLoss: $confirmLoss
      sameDay: $sameDay
      movedRule: $movedRule
    ) {
      date
      slot
    }
  }
`);

const DeleteRoutineOccurrenceDocument = graphql(`
  mutation DeleteRoutineOccurrence($id: ID!, $date: Date!, $scope: CalendarEventScope!) {
    deleteRoutineOccurrence(id: $id, date: $date, scope: $scope) {
      comments {
        body
        createdAt
        updatedAt
      }
    }
  }
`);

const RemoveRoutineExceptionDocument = graphql(`
  mutation RemoveRoutineException($id: ID!, $from: Date!, $comments: [CommentSnapshotInput!], $undo: Boolean, $to: Date) {
    removeRoutineException(id: $id, from: $from, comments: $comments, undo: $undo, to: $to) {
      id
    }
  }
`);

/** Comment deleted with an occurrence, given back by « Annuler ». */
export type CommentSnapshot = DeleteRoutineOccurrenceMutation['deleteRoutineOccurrence']['comments'][number];

const RoutineOccurrenceDaysDocument = graphql(`
  query RoutineOccurrenceDays($routineId: ID!, $from: Date!, $to: Date!) {
    routineOccurrenceDays(routineId: $routineId, from: $from, to: $to)
  }
`);

/**
 * Days that identify the occurrences of one routine in a period (at most about three years), in order: those a shopping
 * list can be for.
 * @param {string | null} routineId Routine (none: nothing read).
 * @param {{ from: string, to: string }} range Period, both days included.
 * @returns {ReturnType<typeof useQuery<string[]>>} Days.
 */
export function useRoutineOccurrenceDays(routineId: string | null, range: { from: string; to: string }) {
  return useQuery({
    queryKey: [...routinesKey, 'occurrence-days', routineId, range.from, range.to],
    queryFn: async (): Promise<string[]> => (await execute(RoutineOccurrenceDaysDocument, { routineId: routineId!, ...range })).routineOccurrenceDays,
    enabled: routineId !== null,
  });
}

const RoutineOccurrencesDocument = graphql(`
  query RoutineOccurrences($from: Date!, $to: Date!, $doneInPeriod: Boolean, $dayList: Boolean) {
    routineOccurrences(from: $from, to: $to, doneInPeriod: $doneInPeriod, dayList: $dayList) {
      routineId
      date
      dueDate
      ruleDueDate
      startDate
      lastDate
      lateFrom
      shownDate
      movedFrom
      cancelled
      reason
      archived
      slots {
        ...OccurrenceSlotFields
      }
      days {
        date
        slots {
          ...OccurrenceSlotFields
        }
      }
    }
  }

  fragment OccurrenceSlotFields on RoutineSlot {
    index
    fromTime
    dueTime
    optional
    done
    doneAt
    windows
    possible
    endDays
    endTime
    duration
    at
    windowsOn
  }
`);

export type RoutineOccurrence = RoutineOccurrencesQuery['routineOccurrences'][number];

/**
 * Occurrences of the routines in a period, with their times of the day ticked (and when): refreshed with the routines.
 * The cancelled ones are there too (`cancelled`, shown struck through) and, for an archived routine, those due before
 * its archiving (`archived`, read only); with `doneInPeriod`, those outside the period with a time of the day done
 * within it too (a time of the day done shows on the day it was done: the agenda); with `dayList`, the list of a
 * single day (« Ma journée », the badge of the menu): those done that day too (the API reads them), each time of the
 * day kept to the hours that day allows.
 * @param {{ from: string, to: string, doneInPeriod?: boolean, dayList?: boolean } | null} range Period (both days included), or null: none.
 * @param {boolean} [enabled] Loaded. Optional. Default = true.
 * @returns {UseQueryResult<RoutineOccurrence[]>} Query state.
 */
export function useRoutineOccurrences(range: { from: string; to: string; doneInPeriod?: boolean; dayList?: boolean } | null, enabled = true) {
  const dayList = range?.dayList ?? false;
  const doneInPeriod = range?.doneInPeriod ?? false;
  return useQuery({
    queryKey: [...routinesKey, 'occurrences', range?.from, range?.to, ...(doneInPeriod ? ['done'] : []), ...(dayList ? ['day'] : [])],
    queryFn: async (): Promise<RoutineOccurrence[]> => (await execute(RoutineOccurrencesDocument, { from: range!.from, to: range!.to, doneInPeriod, dayList })).routineOccurrences,
    enabled: enabled && range !== null,
  });
}

/**
 * Routines and their categories, each routine as the screens read it (`routineRow`: its inherited fields with the values
 * it follows).
 * @returns {Promise<RoutinesDataQuery>} Data.
 */
async function fetchRoutinesData(): Promise<RoutinesDataQuery> {
  const data = await execute(RoutinesDataDocument);
  return { ...data, routineCategories: categoriesShownFor(data.routineCategories, 'ROUTINES'), routines: data.routines.map(routineRow) };
}

/**
 * Milliseconds until the current occurrences of the routines may change: the next day in Paris, or sooner the end of
 * the last window of a current occurrence still running (a night due the day before, at 06:00: the next one becomes
 * current).
 * @param {RoutinesDataQuery | undefined} data Routines loaded.
 * @returns {number} Milliseconds.
 */
function untilRoutinesChange(data: RoutinesDataQuery | undefined): number {
  const now = Date.now();
  const ends = (data?.routines ?? []).map((routine) => (routine.currentLateFrom ? new Date(routine.currentLateFrom).getTime() - now + 1000 : Infinity)).filter((wait) => wait > 0);
  return Math.min(untilNextParisDay(), ...ends);
}

/**
 * Routines and their categories. Refreshed when the window gets the focus back, when the day changes in Paris and when
 * the last window of a current occurrence ends (the current occurrences move with them).
 * @returns {UseQueryResult<RoutinesDataQuery>} Query state.
 */
export function useRoutinesData() {
  return useQuery({ queryKey: routinesKey, queryFn: fetchRoutinesData, refetchOnWindowFocus: true, refetchInterval: (query) => untilRoutinesChange(query.state.data), refetchIntervalInBackground: true });
}

/**
 * Mutation refreshing the routines afterwards, with an optional optimistic change rolled back on error.
 * @param {(variables: V) => Promise<R>} fn Request.
 * @param {(data: RoutinesDataQuery, variables: V) => RoutinesDataQuery} [patch] Immediate cache change. Optional.
 * @param {readonly QueryKey[]} [also] Other queries refreshed too. Optional. Default = none.
 * @param {boolean} [background] Refreshed in the background (the change, shown at once, not held up by the reload of
 * every routine); false: its success comes once the routines are reloaded. Optional. Default = true.
 * @returns {UseMutationResult} Mutation state.
 */
function useRoutineMutation<V, R>(fn: (variables: V) => Promise<R>, patch?: (data: RoutinesDataQuery, variables: V) => RoutinesDataQuery, also: readonly QueryKey[] = [], background = true) {
  return useInvalidatingMutation(fn, {
    invalidate: [routinesKey, ...also],
    optimistic: patch && ((queryClient, variables) => patchQuery<RoutinesDataQuery>(queryClient, routinesKey, (data) => patch(data, variables))),
    background,
  });
}

let pendingCount = 0;

/** Start of the id of a routine being created (not saved yet). */
const PENDING = 'pending-';

/**
 * Tells whether a routine is being created (shown as typed, not saved yet).
 * @param {{ id: string }} routine Routine.
 * @returns {boolean} Whether it is being created.
 */
export const isPendingRoutine = (routine: { id: string }) => routine.id.startsWith(PENDING);

/**
 * Routine being created, as typed (shown until the saved one replaces it): last of the manual order, nothing computed yet.
 * @param {RoutineInput & { draft?: boolean }} input Routine, created as a draft or not.
 * @param {readonly Routine[]} routines Routines in the cache.
 * @returns {Routine} Routine being created.
 */
function pendingRoutine(input: RoutineInput & { draft?: boolean }, routines: readonly Routine[]): Routine {
  return {
    id: `${PENDING}${(pendingCount += 1)}`,
    label: input.label,
    description: input.description ?? null,
    categoryIds: input.categoryIds ?? [],
    priorityId: input.priorityId ?? null,
    typeId: input.typeId ?? null,
    parentId: input.parentId ?? null,
    hasSubRoutines: false,
    startDate: input.startDate,
    recurrence: input.recurrence,
    fromTime: input.fromTime ?? null,
    dueTime: input.dueTime ?? null,
    slotCondition: input.slotCondition ?? null,
    moments: input.moments ?? [],
    reminders: readReminderOutputs(input.reminders),
    deadTimes: input.deadTimes.map((deadTime) => ({ ...deadTime, ringtone: deadTime.ringtone ?? null })),
    savedCountdownIds: [],
    reminderOccurrences: [],
    cases: input.cases ?? [],
    exceptions: [],
    done: false,
    windowFrom: input.fromTime ?? null,
    windowTo: input.dueTime ?? null,
    location: input.location ?? null,
    locationLat: input.locationLat ?? null,
    locationLon: input.locationLon ?? null,
    links: input.links,
    travelBefore: input.travelBefore ?? 0,
    travelAfter: input.travelAfter ?? 0,
    projectId: input.projectId ?? null,
    position: Math.max(-1, ...routines.map((routine) => routine.position)) + 1,
    archived: false,
    draft: input.draft ?? false,
    draftByCascade: false,
    assigneeIds: input.assigneeIds ?? [],
    beneficiaryIds: input.beneficiaryIds ?? [],
    beneficiaryRelationIds: input.beneficiaryRelationIds ?? [],
    libraryDocumentIds: input.libraryDocumentIds ?? [],
    projectResourceIds: input.projectResourceIds ?? [],
    requiredIds: input.requiredIds ?? [],
    relatedIds: input.relatedIds ?? [],
    currentDate: null,
    currentDueDate: null,
    currentLateFrom: null,
    currentRuleDueDate: null,
    firstDate: null,
    nextDate: null,
    nextDueDate: null,
    nextRuleDueDate: null,
    doneDates: [],
    lastDoneAt: null,
    trackedSeconds: 0,
    opensOn: input.opensOn ?? null,
    slots: [],
    inheritedFields: input.inheritedFields ?? [],
    // Nothing shown as inherited until saved (the API gives its origins).
    inheritance: [],
    effective: {
      projectId: input.projectId ?? null,
      assigneeIds: input.assigneeIds ?? [],
      beneficiaryIds: input.beneficiaryIds ?? [],
      beneficiaryRelationIds: input.beneficiaryRelationIds ?? [],
      categoryIds: input.categoryIds ?? [],
      priorityId: input.priorityId ?? null,
      slotCondition: input.slotCondition ?? null,
      opensOn: input.opensOn ?? null,
      location: input.location ?? null,
      locationLat: input.locationLat ?? null,
      locationLon: input.locationLon ?? null,
      startDate: input.startDate,
      recurrence: input.recurrence,
      cases: input.cases ?? [],
      moments: input.moments ?? [],
      exceptions: [],
    },
  };
}

/**
 * A routine with times of the day of its current occurrence ticked or not (for the cache).
 * @param {Routine} routine Routine.
 * @param {number[]} indexes Times of the day.
 * @param {boolean} done Ticked.
 * @param {string | null | ((slot: Routine['slots'][number]) => string | null)} [doneAt] When they were done (ticked), or for each; null: now. Optional. Default = now.
 * @returns {Routine} Changed routine.
 */
function withSlotsDone(routine: Routine, indexes: number[], done: boolean, doneAt: string | null | ((slot: Routine['slots'][number]) => string | null) = null): Routine {
  if (!routine.currentDate) return routine;
  /**
   * When a time of the day ticked was done: the time given (for it), else now.
   * @param {Routine['slots'][number]} slot Time of the day.
   * @returns {string | null} Instant (ISO); null: unticked.
   */
  const at = (slot: Routine['slots'][number]) => (done ? ((typeof doneAt === 'function' ? doneAt(slot) : doneAt) ?? new Date().toISOString()) : null);
  const slots = routine.slots.map((slot) => (indexes.includes(slot.index) ? { ...slot, done, doneAt: at(slot) } : slot));
  const day = routine.currentDate;
  const others = routine.doneDates.filter((value) => value !== day);
  const any = slots.some((slot) => slot.done);
  return {
    ...routine,
    slots,
    done: momentsDone(slots, (index) => slots[index].done),
    doneDates: any ? [day, ...others].sort().reverse() : others,
  };
}

/**
 * Changes a routine in the cached data.
 * @param {RoutinesDataQuery} data Cached data.
 * @param {string} id Routine id.
 * @param {(routine: Routine) => Routine} change Change.
 * @returns {RoutinesDataQuery} New data.
 */
const patchRoutine = (data: RoutinesDataQuery, id: string, change: (routine: Routine) => Routine): RoutinesDataQuery => ({
  ...data,
  routines: patchedById(data.routines, id, change),
});

/** Move of a routine in the global manual order (before another one, or at the end), under a new parent and in new categories when they change. */
export interface RoutineMove {
  id: string;
  /** Routine it goes before; null: at the end. */
  beforeId: string | null;
  /** New parent (null: top level); omitted: unchanged. */
  parentId?: string | null;
  categoryIds?: string[] | null;
}

/**
 * Moves a routine in the cached data, as a task: before another one in the global order (at the end without one), under
 * its new parent and in its new categories.
 * @param {RoutinesDataQuery} data Cached data.
 * @param {RoutineMove} move Move.
 * @returns {RoutinesDataQuery} New data.
 */
function moveInCache(data: RoutinesDataQuery, { id, beforeId, parentId, categoryIds }: RoutineMove): RoutinesDataQuery {
  const ordered = [...data.routines].sort(byPosition);
  const moved = ordered.find((routine) => routine.id === id);
  const others = ordered.filter((routine) => routine.id !== id);
  const index = beforeId ? others.findIndex((routine) => routine.id === beforeId) : others.length;
  if (!moved || index < 0) return data;
  const placed = { ...moved, ...(parentId !== undefined && { parentId }), categoryIds: categoryIds ?? moved.categoryIds };
  return { ...data, routines: movedTo(others, placed, index).map((routine, position) => ({ ...routine, position })) };
}

/**
 * Routines archived or restored in the cached data, as the API does: archiving takes their sub-routines along,
 * restoring brings back their archived parents (the sub-routines archived along come back with the refresh).
 * @param {RoutinesDataQuery} data Cached data.
 * @param {readonly string[]} ids Routines.
 * @param {boolean} archived Archived (else restored).
 * @returns {RoutinesDataQuery} New data.
 */
function archiveInCache(data: RoutinesDataQuery, ids: readonly string[], archived: boolean): RoutinesDataQuery {
  const byId = mapById(data.routines);
  const touched = new Set(
    ids.flatMap((id) => (archived ? [...subtreeOf(data.routines, id)] : [id, ...ancestorsOf(byId, id).map((ancestor) => ancestor.id)])),
  );
  return { ...data, routines: data.routines.map((routine) => (touched.has(routine.id) ? { ...routine, archived } : routine)) };
}

/**
 * Writes routines as saved in the routine data (as they go: their inherited fields with the values they follow).
 * @param {QueryClient} queryClient Query client.
 * @param {readonly Routine[]} saved Routines saved (a routine and its sub-routines).
 * @returns {void}
 */
export function writeRoutines(queryClient: QueryClient, saved: readonly Routine[]): void {
  patchQuery<RoutinesDataQuery>(queryClient, routinesKey, (data) => ({ ...data, routines: saved.reduce((list, routine) => replacedById(list, routineRow(routine)), data.routines) }));
}

/** Inline changes of a routine. */
export interface RoutinePatchValues {
  label?: string;
  description?: string | null;
  links?: ItemLink[];
  deadTimes?: DeadTime[];
  libraryDocumentIds?: string[];
  projectResourceIds?: string[];
  categoryIds?: string[];
  priorityId?: string | null;
  typeId?: string | null;
  parentId?: string | null;
  assigneeIds?: string[];
  beneficiaryIds?: string[];
  beneficiaryRelationIds?: string[];
  requiredIds?: string[];
  relatedIds?: string[];
  projectId?: string | null;
  location?: string | null;
  locationLat?: number | null;
  locationLon?: number | null;
  travelBefore?: number;
  travelAfter?: number;
  reminders?: Reminder[];
  opensOn?: RoutineOpens | null;
  fromTime?: string | null;
  dueTime?: string | null;
  startDate?: string;
  /** Its occurrences « supprimées » (exceptions `NONE`, the common shape), replacing those it has; its other exceptions stay. */
  exceptions?: RoutineException[];
  recurrence?: Recurrence;
  /** Whole repetition (with recurrence): its cases (empty: its rule), moments and condition. */
  cases?: RoutineCaseInput[];
  moments?: RoutineSlot[];
  slotCondition?: SlotCondition | null;
  /** Fields made inherited again (« Rétablir l'héritage »). */
  inherit?: RoutineInheritableField[];
  /** Fields emptied on purpose (« Vider »; never its first time nor its repetition). */
  clear?: RoutineInheritableField[];
  /** Days of the rule of exceptions restored with the change, all or nothing (sent apart from the patch). */
  restoredExceptions?: string[];
}

export type { RoutineBulkChanges };

/**
 * Routine as the input of a full update (to put it back as it was).
 * @param {Routine} routine Routine.
 * @returns {RoutineInput} Input.
 */
export function routineInputOf(routine: Routine): RoutineInput {
  return {
    label: routine.label,
    description: routine.description,
    categoryIds: routine.categoryIds,
    priorityId: routine.priorityId,
    typeId: routine.typeId,
    parentId: routine.parentId,
    startDate: routine.startDate,
    recurrence: storedRecurrence(routine.recurrence) ?? (routine.recurrence as Recurrence),
    fromTime: routine.fromTime,
    dueTime: routine.dueTime,
    slotCondition: readSlotCondition(routine.slotCondition),
    moments: routine.moments as RoutineInput['moments'],
    reminders: routine.reminders,
    deadTimes: routine.deadTimes,
    cases: routine.cases as RoutineInput['cases'],
    location: routine.location,
    locationLat: routine.locationLat,
    locationLon: routine.locationLon,
    links: linkInputs(routine.links),
    travelBefore: routine.travelBefore,
    travelAfter: routine.travelAfter,
    projectId: routine.projectId,
    assigneeIds: routine.assigneeIds,
    beneficiaryIds: routine.beneficiaryIds,
    beneficiaryRelationIds: routine.beneficiaryRelationIds,
    libraryDocumentIds: routine.libraryDocumentIds,
    projectResourceIds: routine.projectResourceIds,
    requiredIds: routine.requiredIds,
    relatedIds: routine.relatedIds,
    opensOn: routine.opensOn as RoutineInput['opensOn'],
    // Its inheritance given back too (an undo, a copy under the same parent).
    inheritedFields: routine.inheritedFields as RoutineInheritableField[],
    // Its own exceptions, given back by an undo (a new routine, a copy, takes none).
    exceptions: routine.exceptions as RoutineInput['exceptions'],
  };
}

/**
 * A routine with bulk changes applied (for the cache).
 * @param {Routine} routine Routine.
 * @param {RoutineBulkChanges} changes Changes.
 * @returns {Routine} Changed routine.
 */
function withBulkChanges(routine: Routine, changes: RoutineBulkChanges): Routine {
  return {
    // Fields given a value are its own at once.
    ...ownedFields(routine, routineFieldsGiven(changes)),
    categoryIds: changedList(routine.categoryIds, changes.addCategoryIds, changes.removeCategoryIds),
    assigneeIds: changedList(routine.assigneeIds, changes.addAssigneeIds, changes.removeAssigneeIds),
    requiredIds: changedList(routine.requiredIds, changes.addRequiredIds, changes.removeRequiredIds).filter((id) => id !== routine.id),
    relatedIds: changedList(routine.relatedIds, changes.addRelatedIds, changes.removeRelatedIds).filter((id) => id !== routine.id),
    ...routineBulkValues(changes),
    ...(changes.parentId !== undefined && { parentId: changes.parentId }),
    // Made top-level: it inherits nothing any more.
    ...(changes.parentId === null && { inheritedFields: [] }),
    ...(changes.fromTime !== undefined && { fromTime: changes.fromTime }),
    ...(changes.dueTime !== undefined && { dueTime: changes.dueTime }),
    ...(changes.startDate !== undefined && { startDate: changes.startDate }),
    ...(changes.recurrence !== undefined && { recurrence: changes.recurrence }),
  };
}

/**
 * Mutations of the routines and their categories.
 * @returns {object} Mutations.
 */
export function useRoutineMutations() {
  return {
    // Shown at once, as typed, until the saved routine (its occurrences computed) replaces it. A copy (copyOf) leaves
    // out the former links of the routine copied out of its project tree (the API does). Created as a draft with `draft`.
    create: useRoutineMutation(
      async ({ copyOf, draft, ...input }: RoutineInput & { copyOf?: string | null; draft?: boolean }) => (await execute(CreateRoutineDocument, { input, copyOf, draft })).createRoutine,
      // A routine given a sub-routine becomes a parent at once (no « Faite » button any more).
      (data, input) => ({
        ...data,
        routines: [...(input.parentId ? patchedById(data.routines, input.parentId, (routine) => ({ ...routine, hasSubRoutines: true })) : data.routines), pendingRoutine(input, data.routines)],
      }),
    ),
    /** Copies the sub-routines of a routine under its copy (theirs too). */
    copySubRoutines: useRoutineMutation(async (variables: { fromId: string; toId: string }) => (await execute(CopySubRoutinesDocument, variables)).copySubRoutines),
    /**
     * Turns a task into a routine, once what it loses is confirmed (`conversionDialog`); gives the routine as saved, as
     * the screens read it (`routineRow`).
     * The tasks and the times are refreshed too (the task is gone, its times are the routine's).
     */
    convertTask: useRoutineMutation(
      async (id: string) =>
        withLossConfirmation(
          async (confirm) => routineRow((await execute(ConvertTaskToRoutineDocument, { id, confirm })).convertTaskToRoutine),
          (lost: ConversionLoss) => conversionDialog('TASK_TO_ROUTINE', lost),
        ),
      undefined,
      [tasksQueryKey, timeQueryKey],
    ),
    /** Turns a routine into a task, once what it loses is confirmed; gives the task saved (its id). */
    convertToTask: useRoutineMutation(
      async (id: string) =>
        withLossConfirmation(
          async (confirm) => (await execute(ConvertRoutineToTaskDocument, { id, confirm })).convertRoutineToTask,
          (lost: ConversionLoss) => conversionDialog('ROUTINE_TO_TASK', lost),
        ),
      undefined,
      [tasksQueryKey, timeQueryKey],
    ),
    // Shown at once; the routine and its sub-routines written from the answer, and only what its fields touch reloaded
    // besides (its « quand »: the occurrences; its project or parent: the tasks too, contributors attached).
    patch: useInvalidatingMutation(
      // Exceptions restored with it (`restoredExceptions`, sent apart): all or nothing, with the change.
      async ({ id, input: { restoredExceptions, ...input } }: { id: string; input: RoutinePatchValues }) =>
        withLossConfirmation(async (confirmLoss) => (await execute(PatchRoutineDocument, { id, input, confirmLoss, restoredExceptions })).patchRoutine),
      {
        invalidate: ({ input }) => routineTouchedKeys(input),
        holds: [routinesKey],
        optimistic: (queryClient, { id, input }) =>
          patchQuery<RoutinesDataQuery>(queryClient, routinesKey, (data) =>
            patchRoutine(data, id, (routine) => ({
              // Its values given are its own at once; inherited again or emptied, the answer tells their values.
              ...ownedFields(routine, routineFieldsGiven(input)),
              ...(Object.fromEntries(Object.entries(input).filter(([key]) => key !== 'inherit' && key !== 'clear' && key !== 'restoredExceptions' && key !== 'exceptions')) as Partial<Routine>),
              // Its own occurrences « supprimées » given, its other exceptions kept (as the API saves them).
              ...(input.exceptions && withOwnListed(routine, input.exceptions)),
              reminders: input.reminders ? readReminderOutputs(input.reminders) : routine.reminders,
            })),
          ),
        written: (queryClient, { routines }) => writeRoutines(queryClient, routines),
        background: true,
      },
    ),
    // Under another parent, the occurrences its « quand » inherited loses are confirmed, as in the panel; declined, nothing moves.
    move: useRoutineMutation(
      async (variables: RoutineMove) => withLossConfirmation(async (confirmLoss) => (await execute(MoveRoutineDocument, { ...variables, confirmLoss })).moveRoutine),
      moveInCache,
    ),
    setDone: useRoutineMutation(
      async (variables: { id: string; done: boolean; date?: string | null; slot?: number | null; doneAt?: string | null }) => (await execute(SetRoutineDoneDocument, variables)).setRoutineDone,
      (data, { id, done, date, slot, doneAt }) => patchRoutine(data, id, (routine) => (date && date !== routine.currentDate ? routine : withSlotsDone(routine, [slot ?? 0], done, doneAt))),
    ),
    // Onto a day that has its own occurrence: keeping both or merging them is asked first (unless given); cancelled,
    // nothing moves. Gives the day that identifies the occurrence now, and whether it was merged into that day's.
    moveOccurrence: useRoutineMutation(async ({ sameDay: given, ...variables }: { id: string; date: string; to: string; times?: RoutineMoveTimes; sameDay?: RoutineSameDayChoice }) => {
      let chosen = given;
      const key = await withSameDayChoice(async (sameDay = given) => {
        chosen = sameDay;
        return (await execute(MoveRoutineOccurrenceDocument, { ...variables, sameDay })).moveRoutineOccurrence;
      });
      return { key, merged: chosen === 'MERGE' };
    }),
    // A rule on the last day of the month moved to another day: its new rule is asked first (`withMovedRuleChoice`).
    // Its success comes once the occurrences are reloaded: the panel then follows the day and rank it gives back.
    changeOccurrence: useRoutineMutation(
      async (variables: { id: string; date: string; scope: CalendarEventScope; to: string; slot: number; fromTime: string | null; dueTime: string | null; at?: string | null }) =>
        withMovedRuleChoice((movedRule) =>
          withLossConfirmation(async (confirmLoss) =>
            withSameDayChoice(async (sameDay) => (await execute(ChangeRoutineOccurrenceDocument, { ...variables, confirmLoss, sameDay, movedRule } as never)).changeRoutineOccurrence),
          ),
        ),
      undefined,
      [],
      false,
    ),
    deleteOccurrence: useRoutineMutation(
      async (variables: { id: string; date: string; scope: CalendarEventScope }) => (await execute(DeleteRoutineOccurrenceDocument, variables as never)).deleteRoutineOccurrence,
    ),
    removeException: useRoutineMutation(
      async (variables: { id: string; from: string; comments?: CommentSnapshot[]; undo?: boolean; to?: string | null }) => (await execute(RemoveRoutineExceptionDocument, variables as never)).removeRoutineException,
    ),
    bulkUpdate: useRoutineMutation(
      async (variables: { ids: string[]; changes: RoutineBulkChanges }) =>
        withLossConfirmation(async (confirmLoss) => (await execute(BulkUpdateRoutinesDocument, { ...variables, confirmLoss })).bulkUpdateRoutines),
      (data, { ids, changes }) => ({ ...data, routines: data.routines.map((routine) => (ids.includes(routine.id) ? withBulkChanges(routine, changes) : routine)) }),
      [tasksQueryKey],
    ),
    bulkArchive: useRoutineMutation(
      async (variables: { ids: string[]; archived: boolean }) => (await execute(BulkSetRoutinesArchivedDocument, variables)).bulkSetRoutinesArchived,
      (data, { ids, archived }) => archiveInCache(data, ids, archived),
    ),
    bulkDone: useRoutineMutation(
      // Ticked « Faites le » a day (doneOn): each time of the day at its scheduled time that day, as the API reads it;
      // dates: the occurrence of each (the one shown); ticks: only those times of the day, each at the time it was done
      // (the « Annuler » of an untick).
      async (variables: { ids: string[]; done: boolean; doneOn?: string | null; dates?: string[] | null; ticks?: { id: string; slot: number; doneAt: string }[] }) =>
        (await execute(BulkSetRoutinesDoneDocument, variables)).bulkSetRoutinesDone,
      (data, { ids, done, doneOn, ticks }) => {
        const now = new Date();
        /**
         * Time of the day given again to a routine, with when it was done.
         * @param {string} id Routine.
         * @param {number} index Time of the day.
         * @returns {string | undefined} When it was done; none: not given.
         */
        const given = (id: string, index: number) => (done ? ticks?.find((tick) => tick.id === id && tick.slot === index)?.doneAt : undefined);
        return {
          ...data,
          routines: data.routines.map((routine) =>
            ids.includes(routine.id) && routine.currentDate
              ? withSlotsDone(
                  routine,
                  // Those ticked already keep their time; ticks given, only those.
                  // A moment possible on no day of the occurrence is not ticked with the others (as the API does).
                  (done && !ticks ? possibleSlots(routine.slots) : routine.slots).filter((slot) => (!done || !slot.done) && (!done || !ticks || given(routine.id, slot.index))).map((slot) => slot.index),
                  done,
                  (slot) => given(routine.id, slot.index) ?? (doneOn ? routineBulkDoneAt(doneOn, slot, now).toISOString() : null),
                )
              : routine,
          ),
        };
      },
    ),
    bulkRemove: useRoutineMutation(
      async (variables: { ids: string[]; deleteSubRoutines: boolean }) => (await execute(BulkDeleteRoutinesDocument, variables)).bulkDeleteRoutines,
    ),
    /**
     * Puts routines back as they were (undo of a bulk change: the archived values given back accepted; one given back
     * under the parent it was a draft along with is so again).
     */
    restore: useRoutineMutation(async (routines: Routine[]) => {
      for (const routine of routines) await execute(UpdateRoutineDocument, { id: routine.id, input: routineInputOf(routine), restoring: true, draftByCascade: routine.draftByCascade });
      return routines.length;
    }),
  };
}
