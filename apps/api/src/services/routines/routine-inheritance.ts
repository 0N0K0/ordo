import { boundByParent, changedInheritance, datedExceptions, keptEntries, effectiveRoutine, settledOwnExceptions, fieldsEqualToInherited, ROUTINE_INHERITED_COLUMNS, ROUTINE_REPETITION_FIELDS, inheritedExceptionRefusal, ownExceptionsAfter, ownExceptionsBeside, routineFieldsGiven, marksInherited, ROUTINE_INHERITABLE_FIELDS, ROUTINE_REQUIRED_FIELDS, type EffectiveRoutine, type RoutineInheritableField, type RoutineException } from '@ordo/shared';
import { prisma } from '../../db';
import { Prisma, type Routine } from '../../generated/prisma/client';
import { clientError, fieldError } from '../../graphql/errors';
import { toJson } from '../core/json';
import { connectIds } from '../core/relations';
import { storedMoves } from './routine-occurrences';

/** People and categories of a routine its inheritance reads (a Prisma include). */
const INHERITED_LINKS = {
  assignees: { select: { id: true } },
  beneficiaries: { select: { id: true } },
  beneficiaryRelations: { select: { id: true } },
  categories: { select: { id: true } },
} as const;

/** Stored routine with the ids of its people and categories, as its inheritance reads it. */
export type StoredInheritingRoutine = Routine & {
  assigneeIds: string[];
  beneficiaryIds: string[];
  beneficiaryRelationIds: string[];
  categoryIds: string[];
};

/**
 * Every routine of the current workspace (archived ones too: a parent archived still gives its values), by id, for
 * `effectiveRoutine`.
 * @returns {Promise<Map<string, StoredInheritingRoutine>>} Routines.
 */
export async function loadRoutineInheritance(): Promise<Map<string, StoredInheritingRoutine>> {
  const rows = await prisma.routine.findMany({ include: INHERITED_LINKS });
  const ids = (items: { id: string }[]) => items.map((item) => item.id);
  return new Map(
    rows.map(({ assignees, beneficiaries, beneficiaryRelations, categories, ...row }) => [
      row.id,
      { ...row, assigneeIds: ids(assignees), beneficiaryIds: ids(beneficiaries), beneficiaryRelationIds: ids(beneficiaryRelations), categoryIds: ids(categories) },
    ]),
  );
}

/**
 * Effective routine of an id (`effectiveRoutine`): the stored row, each inherited field from its parent; none for a
 * routine missing.
 * @param {ReadonlyMap<string, StoredInheritingRoutine>} byId Loaded routines.
 * @param {string} id Routine.
 * @returns {EffectiveRoutine<StoredInheritingRoutine> | null} Routine as it goes.
 */
export function effectiveRoutineOf(byId: ReadonlyMap<string, StoredInheritingRoutine>, id: string): EffectiveRoutine<StoredInheritingRoutine> | null {
  const routine = byId.get(id);
  return routine ? effectiveRoutine(routine, byId) : null;
}

/**
 * Inherited list of a routine once changed by a partial input: fields set to inherit, those given a value or emptied
 * left out; none without parent.
 * @param {readonly string[]} current Fields it inherits now.
 * @param {{ inherit?: readonly RoutineInheritableField[] | null, clear?: readonly RoutineInheritableField[] | null, input: object, hasParent: boolean }} change Change.
 * @returns {RoutineInheritableField[]} Fields inherited.
 */
export function changedRoutineInheritance(
  current: readonly string[],
  change: { inherit?: readonly RoutineInheritableField[] | null; clear?: readonly RoutineInheritableField[] | null; input: object; hasParent: boolean },
): RoutineInheritableField[] {
  return changedInheritance(current, { inherit: change.inherit, own: [...routineFieldsGiven(change.input), ...(change.clear ?? [])], hasParent: change.hasParent, fields: ROUTINE_INHERITABLE_FIELDS });
}

/**
 * Values of a routine input emptying fields on purpose (« Vider »), its exceptions included. Its first time and its
 * repetition cannot be emptied.
 * @param {readonly RoutineInheritableField[] | null | undefined} fields Fields emptied.
 * @returns {Record<string, unknown>} Input values.
 */
export function clearedRoutineInput(fields: readonly RoutineInheritableField[] | null | undefined): Record<string, unknown> {
  const cleared = new Set(fields ?? []);
  if (ROUTINE_REQUIRED_FIELDS.some((field) => cleared.has(field))) throw fieldError('clear', 'La première fois et la répétition d’une routine ne se vident pas : donnez-lui les siennes ou rétablissez l’héritage.');
  return {
    ...(cleared.has('PROJECT') && { projectId: null }),
    ...(cleared.has('ASSIGNEES') && { assigneeIds: [] }),
    ...(cleared.has('BENEFICIARIES') && { beneficiaryIds: [], beneficiaryRelationIds: [] }),
    ...(cleared.has('SLOT_CONDITION') && { slotCondition: null }),
    ...(cleared.has('OPENS_ON') && { opensOn: null }),
    ...(cleared.has('LOCATION') && { location: null, locationLat: null, locationLon: null }),
    ...(cleared.has('CATEGORIES') && { categoryIds: [] }),
    ...(cleared.has('PRIORITY') && { priorityId: null }),
    ...(cleared.has('CASES') && { cases: [] }),
    ...(cleared.has('MOMENTS') && { moments: [], fromTime: null, dueTime: null }),
    ...(cleared.has('MOVES') && { moves: [] }),
  };
}

/**
 * Exceptions of the parent of a routine that inherits them (`MOVES`), as its parent goes by them, and its label; none
 * when it does not inherit them.
 * @param {{ parentId: string | null, inheritedFields: readonly string[] }} routine Routine.
 * @param {ReadonlyMap<string, StoredInheritingRoutine>} [byId] Routines already loaded for the same change. Optional. Default = loaded here.
 * @returns {Promise<{ label: string, moves: RoutineException[] } | null>} Exceptions of its parent.
 */
export async function parentExceptions(
  routine: { parentId: string | null; inheritedFields: readonly string[] },
  byId?: ReadonlyMap<string, StoredInheritingRoutine>,
): Promise<{ label: string; moves: RoutineException[] } | null> {
  if (!marksInherited(routine, 'MOVES')) return null;
  const parent = effectiveRoutineOf(byId ?? (await loadRoutineInheritance()), routine.parentId!);
  return parent ? { label: parent.routine.label, moves: storedMoves(parent.routine.moves) } : null;
}

/**
 * Refuses a change of an occurrence of a routine whose day follows an exception of its parent binding it
 * (`boundByParent`: « supprimée », « annulée », moved to another day): only its parent changes it
 * (`inheritedExceptionRefusal`).
 * @param {{ parentId: string | null, inheritedFields: readonly string[] }} routine Routine.
 * @param {string} day Day of the rule of the occurrence.
 * @returns {Promise<void>}
 */
export async function assertNotBoundByParent(routine: { parentId: string | null; inheritedFields: readonly string[] }, day: string): Promise<void> {
  const parent = await parentExceptions(routine);
  if (parent && boundByParent(parent.moves, day)) throw clientError('BAD_USER_INPUT', inheritedExceptionRefusal('routine', parent.label));
}

/**
 * Data saving exceptions written on a routine (an occurrence moved, cancelled, merged or given back): those it goes by
 * once written, as its own ones (`moves`). While it inherits its parent's (`MOVES`), each one added or changed becomes
 * its own (`ownExceptionsAfter`); a write touching one of its parent's that binds it is refused
 * (`inheritedExceptionRefusal`). A change of its whole rhythm (`beside`) keeps its own ones on the days those of its
 * parent leave free, never touching its parent's (`ownExceptionsBeside`).
 * @param {{ parentId: string | null, inheritedFields: readonly string[], moves: unknown }} routine Routine (its parent, stored list and own exceptions).
 * @param {readonly RoutineException[]} after Exceptions it goes by once written (`beside`: its own ones once written).
 * @param {boolean} [beside] A change of its whole rhythm. Optional. Default = false.
 * @returns {Promise<{ moves: Prisma.InputJsonValue, inheritedFields: string[] }>} Prisma data.
 */
export async function ownMovesData(
  routine: { parentId: string | null; inheritedFields: readonly string[]; moves: unknown },
  after: readonly RoutineException[],
  beside = false,
): Promise<{ moves: Prisma.InputJsonValue; inheritedFields: string[] }> {
  const parent = await parentExceptions(routine);
  const own = !parent ? after : beside ? ownExceptionsBeside(parent.moves, after) : ownExceptionsAfter(parent.moves, after, storedMoves(routine.moves));
  if (!own) throw clientError('BAD_USER_INPUT', inheritedExceptionRefusal('routine', parent!.label));
  return { moves: toJson(own), inheritedFields: [...routine.inheritedFields] };
}

/**
 * Before routines lose their parent (made top-level, parent deleted): each field they inherit becomes their own, with
 * the value they went by (nothing changes for the user), and they inherit nothing more.
 * @param {readonly string[]} ids Routines.
 * @returns {Promise<() => Promise<void>>} Puts their inherited lists and own values of a combined field (exceptions, « Horaires ») back (the change that took their parent away failed).
 */
export async function freezeRoutineInheritance(ids: readonly string[]): Promise<() => Promise<void>> {
  const inheriting = await prisma.routine.findMany({ where: { id: { in: [...ids] }, NOT: { inheritedFields: { isEmpty: true } } }, select: { id: true, inheritedFields: true, moves: true } });
  // Its own exceptions back too (frozen, they became those it went by).
  const thaw = async () => {
    await prisma.$transaction(inheriting.map((routine) => prisma.routine.update({ where: { id: routine.id }, data: { inheritedFields: routine.inheritedFields, moves: toJson(routine.moves) } })));
  };
  if (!inheriting.length) return thaw;
  const byId = await loadRoutineInheritance();
  const json = (value: unknown) => (value === null ? Prisma.DbNull : toJson(value));
  await prisma.$transaction(
    inheriting.map(({ id }) => {
      const { routine } = effectiveRoutineOf(byId, id)!;
      const inherited = new Set(byId.get(id)!.inheritedFields);
      return prisma.routine.update({
        where: { id },
        data: {
          inheritedFields: [],
          ...(inherited.has('PROJECT') && { projectId: routine.projectId }),
          ...(inherited.has('ASSIGNEES') && { assignees: { set: connectIds(routine.assigneeIds) } }),
          ...(inherited.has('BENEFICIARIES') && { beneficiaries: { set: connectIds(routine.beneficiaryIds) }, beneficiaryRelations: { set: connectIds(routine.beneficiaryRelationIds) } }),
          ...(inherited.has('CATEGORIES') && { categories: { set: connectIds(routine.categoryIds) } }),
          ...(inherited.has('PRIORITY') && { priorityId: routine.priorityId }),
          ...(inherited.has('SLOT_CONDITION') && { slotCondition: json(routine.slotCondition), scheduleIds: routine.scheduleIds, excludedScheduleIds: routine.excludedScheduleIds }),
          ...(inherited.has('OPENS_ON') && { opensOn: json(routine.opensOn) }),
          ...(inherited.has('LOCATION') && { location: routine.location, locationLat: routine.locationLat, locationLon: routine.locationLon }),
          ...(inherited.has('START_DATE') && { startDate: routine.startDate }),
          ...(inherited.has('RECURRENCE') && { recurrence: toJson(routine.recurrence), scheduleId: routine.scheduleId, scheduleAnchor: routine.scheduleAnchor }),
          ...(inherited.has('CASES') && { cases: toJson(routine.cases) }),
          ...(inherited.has('MOMENTS') && { moments: toJson(routine.moments), fromTime: routine.fromTime, dueTime: routine.dueTime }),
          ...(inherited.has('MOVES') && { moves: toJson(routine.moves) }),
        },
      });
    }),
  );
  return thaw;
}

/**
 * Keeps the stored project of the routines inheriting it equal to their effective one (a project inherited is stored
 * too: tracked time, links in the project tree), after a change of project up their chain.
 * @returns {Promise<string[]>} Routines whose project changed.
 */
export async function syncInheritedRoutineProjects(): Promise<string[]> {
  const byId = await loadRoutineInheritance();
  const changed = [...byId.values()].flatMap((stored) => {
    if (!marksInherited(stored, 'PROJECT')) return [];
    const { routine } = effectiveRoutineOf(byId, stored.id)!;
    return routine.projectId !== stored.projectId ? [{ id: stored.id, projectId: routine.projectId }] : [];
  });
  if (changed.length) await prisma.$transaction(changed.map((item) => prisma.routine.update({ where: { id: item.id }, data: { projectId: item.projectId } })));
  return changed.map((item) => item.id);
}

/**
 * Fields of a routine compared with those it would inherit (`inheritEqualRoutineValues`): all but its exceptions
 * (combined with its parent's, compared exception by exception).
 */
const COMPARED_ROUTINE_COLUMNS: Partial<Record<RoutineInheritableField, readonly (keyof StoredInheritingRoutine)[]>> = Object.fromEntries(
  Object.entries(ROUTINE_INHERITED_COLUMNS).filter(([field]) => field !== 'MOVES'),
);

/**
 * Makes inherited the fields of sub-routines whose own value is the one they would inherit (`fieldsEqualToInherited`:
 * empty equal to empty, lists without their order; the « Répétition et moments » together, `ROUTINE_REPETITION_FIELDS`):
 * the routines saved and their direct sub-routines (a parent changed may make theirs equal). Only their inherited list
 * is written (their own values, then unused, stay).
 * @param {readonly string[]} ids Routines saved.
 * @returns {Promise<Set<string>>} Routines whose inherited list changed.
 */
export async function inheritEqualRoutineValues(ids: readonly string[]): Promise<Set<string>> {
  const changed = new Set<string>();
  if (!ids.length) return changed;
  const writes: Prisma.PrismaPromise<unknown>[] = [];
  const byId = await loadRoutineInheritance();
  const targets = new Set([...ids, ...[...byId.values()].filter((routine) => routine.parentId && ids.includes(routine.parentId)).map((routine) => routine.id)]);
  for (const id of targets) {
    const routine = byId.get(id);
    if (!routine?.parentId) continue;
    const fields = fieldsEqualToInherited(
      routine,
      COMPARED_ROUTINE_COLUMNS,
      (field) => effectiveRoutine({ ...routine, inheritedFields: [...routine.inheritedFields, field] }, byId).routine,
      [ROUTINE_REPETITION_FIELDS],
    );
    // Its exceptions, day by day: those identical to its parent's left out; all the same, inherited.
    const parent = byId.get(routine.parentId);
    const ownMoves = datedExceptions(routine.moves);
    const moves = parent ? settledOwnExceptions(marksInherited(routine, 'MOVES'), datedExceptions(effectiveRoutine(parent, byId).routine.moves), ownMoves) : { inherit: false, own: null };
    // Its exceptions inherited only with its repetition (its parent's would apply to a rhythm of its own otherwise).
    const repetitionInherited = ROUTINE_REPETITION_FIELDS.every((field) => marksInherited(routine, field) || fields.includes(field));
    if (moves.inherit && repetitionInherited) fields.push('MOVES');
    const settledMoves = moves.inherit && !repetitionInherited ? null : moves.own && keptEntries(routine.moves, ownMoves, moves.own);
    if (!fields.length && !settledMoves) continue;
    writes.push(
      prisma.routine.update({
        where: { id },
        data: {
          ...(fields.length && { inheritedFields: ROUTINE_INHERITABLE_FIELDS.filter((field) => marksInherited(routine, field) || fields.includes(field)) }),
          ...(settledMoves && { moves: toJson(settledMoves) }),
        },
      }),
    );
    changed.add(id);
  }
  // All marked, or none.
  if (writes.length) await prisma.$transaction(writes);
  return changed;
}
