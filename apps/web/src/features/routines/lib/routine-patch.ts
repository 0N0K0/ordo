import { readOpens, ROUTINE_INHERITED_COLUMNS, type Recurrence, type RoutineCase, type RoutineInheritableField, type RoutineOpens } from '@ordo/shared';
import type { QueryKey } from '@tanstack/react-query';
import { reloadingNothing, touchedKeys } from '../../../api/mutation';
import { routinesKey, tasksQueryKey } from '../../../api/query-keys';
import type { RoutinePatchValues } from '../api';
import { ruleOf } from './routine-format';

/** Fields of the panel of a routine changed, as its form holds them. */
export type RoutinePanelChanges = Partial<Record<string, unknown>> & {
  description?: string;
  recurrence?: Recurrence;
  cases?: RoutineCase[];
  opensOn?: RoutineOpens | null;
  inheritedFields?: RoutineInheritableField[];
};

/** A routine as saved, what its patch reads from it. */
export interface PatchedRoutine {
  inheritedFields: readonly string[];
  recurrence: unknown;
  cases: unknown;
  opensOn: unknown;
}

/**
 * Patch of a routine from the fields of its panel changed (`useFieldSave`): only those fields. Its inherited list
 * changed by « Rétablir l'héritage » becomes `inherit` (the parent's values given with it left out: the API takes
 * them), by « Vider » `clear` (its emptied values left out); a field dropped from the list without its values (made
 * top-level) is left to the API. An empty description is none. A repetition changed takes its « Ouverture » away when it
 * no longer fits it (a monthly one on a daily rule, any with cases). Times of the day given with their moments: the
 * moments only.
 * @param {RoutinePanelChanges} changes Fields changed.
 * @param {PatchedRoutine} saved Routine as saved (its inherited list, its repetition and « Ouverture »).
 * @returns {RoutinePatchValues} Patch.
 */
export function routinePatch(changes: RoutinePanelChanges, saved: PatchedRoutine): RoutinePatchValues {
  const { inheritedFields, ...given } = changes;
  const patch: Record<string, unknown> = { ...given };
  if (inheritedFields) {
    const before = new Set(saved.inheritedFields);
    const after = new Set<string>(inheritedFields);
    const inherit = inheritedFields.filter((field) => !before.has(field));
    // Emptied on purpose: dropped from the list with its values given (empty).
    const clear = [...before].filter((field) => !after.has(field) && (ROUTINE_INHERITED_COLUMNS[field as RoutineInheritableField] ?? []).some((key) => key in given)) as RoutineInheritableField[];
    for (const field of [...inherit, ...clear]) for (const key of ROUTINE_INHERITED_COLUMNS[field] ?? []) delete patch[key];
    if (inherit.length) patch.inherit = inherit;
    if (clear.length) patch.clear = clear;
  }
  if (typeof patch.description === 'string') patch.description = patch.description || null;
  if ('moments' in patch) {
    delete patch.fromTime;
    delete patch.dueTime;
  }
  if ('recurrence' in patch || 'cases' in patch) {
    const opensOn = 'opensOn' in patch ? (patch.opensOn as RoutineOpens | null) : readOpens(saved.opensOn);
    const cases = (patch.cases ?? saved.cases ?? []) as unknown[];
    const recurrence = (patch.recurrence as Recurrence | undefined) ?? ruleOf(saved);
    // Its cases each keep theirs; one not fitting the frequency is sent as it is (the API refuses it, its error said).
    if (opensOn && (cases.length || !recurrence)) patch.opensOn = null;
  }
  return patch as RoutinePatchValues;
}

/** Fields of a routine that touch only the routine and its sub-routines (written from the answer): nothing reloaded. */
const ROUTINE_OWN_FIELDS = reloadingNothing<keyof RoutinePatchValues>([
    'label',
    'description',
    'links',
    'location',
    'locationLat',
    'locationLon',
    'categoryIds',
    'priorityId',
    'typeId',
    'assigneeIds',
    'beneficiaryIds',
    'beneficiaryRelationIds',
    'reminders',
    'deadTimes',
    'libraryDocumentIds',
    'projectResourceIds',
    'requiredIds',
  ]);

/**
 * Queries a patch of a routine reloads besides the routines written from its answer: none for its own fields (a
 * label, its beneficiaries, also made inherited again or emptied); its « quand », links to other routines and travel
 * the routines (their occurrences); its project or parent the tasks too (contributors attached to the project).
 * @param {RoutinePatchValues} input Patch.
 * @returns {QueryKey[]} Keys.
 */
export function routineTouchedKeys({ inherit, clear, restoredExceptions, ...changes }: RoutinePatchValues): QueryKey[] {
  // A field made inherited again or emptied touches what its values do.
  const columns = Object.fromEntries([...(inherit ?? []), ...(clear ?? [])].flatMap((field) => (ROUTINE_INHERITED_COLUMNS[field] ?? []).map((key) => [key, null])));
  return touchedKeys({ ...columns, ...changes, ...(restoredExceptions?.length && { exceptions: restoredExceptions }) }, { ...ROUTINE_OWN_FIELDS, projectId: [routinesKey, tasksQueryKey], parentId: [routinesKey, tasksQueryKey] }, [routinesKey]);
}
