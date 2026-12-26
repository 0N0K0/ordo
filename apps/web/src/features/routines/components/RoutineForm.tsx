import { mapById, DRAFT_TIME_MESSAGE } from '@ordo/shared';
import { archivedAbove } from '../../../lib/archive';
import { CancelledBadge } from '../../../components/feedback/CancelledBadge';
import { useRef } from 'react';
import { formatDuration, readDeadTimes, readReminders, ROUTINE_REPETITION_FIELDS, type DeadTime, type Reminder, type RoutineException } from '@ordo/shared';
import { countOf, removedLinksNote } from '../../../lib/text';
import { summaryLabels } from '../../../components/actions/fold-summary';
import { alarmSummary } from '../../../components/inputs/reminder-presets';
import { NO_SUGGESTIONS, NO_TARGETS } from '../../../components/markdown/remark-references';
import { Group, Select } from '@mantine/core';
import {
  readOpens,
  readSlotCondition,
  type ItemLink,
  type Recurrence,
  type RoutineCase,
  type RoutineInheritableField,
  type RoutineInput,
  type RoutineOpens,
  ROUTINE_REQUIRED_FIELDS,
  routineSchema,
  type RoutineSlot,
  type SlotCondition,
  subtreeOf,
} from '@ordo/shared';
import { BatchMultiSelect } from '../../../components/inputs/BatchMultiSelect';
import { categoryOptions } from '../../../components/tree/category-tree';
import { unarchived, unarchivedOffered } from '../../../lib/archive';
import { parisToday } from '../../../lib/dates';
import { useAppForm } from '../../../hooks/use-app-form';
import { useFieldSave } from '../../../hooks/use-field-save';
import { hasFieldError } from '../../../lib/form';
import { formCallbacks } from '../../../components/feedback/form-feedback';
import { notifySuccess } from '../../../components/feedback/notify';
import { ArchivedBadge } from '../../../components/feedback/ArchivedBadge';
import { DateField } from '../../../components/inputs/DateField';
import { FormDescription } from '../../../components/markdown/DescriptionSection';
import { DraftButton } from '../../../components/actions/DraftButton';
import { DetailLayout, PanelGroup } from '../../../components/panels/DetailLayout';
import { PANEL_GROUPS } from '../../../components/panels/panel-groups';
import { TrackedTime } from '../../time/components/TrackedTime';
import { onRoutine } from '../../time/api';
import { RoutineDoneToggles } from './DoneToggle';
import { OccurrenceShopping } from '../../shopping/components/OccurrenceShopping';
import { addSubRoutineEntry, openRoutineForm } from './open-routine-form';
import { AssigneesSelect, LabelSelect, ProjectSelect } from '../../tasks/components/task-ui';
import { useTaskContext } from '../../tasks/hooks/use-task-context';
import { useRoutineMutations, useRoutinesData, type Routine } from '../api';
import { blockedRoutineIds, cancelledOn, DAILY, linkableRoutine, listedOf, panelOccurrence, routineTreeOptions, ruleOf } from '../lib/routine-format';
import { routinePatch } from '../lib/routine-patch';
import * as fmt from '../../../lib/format';
import { RoutinePlace, RoutineReminders, RoutineRepetition } from './RoutineSchedule';
import { treeSelectProps } from '../../../components/tree/tree-select';
import { BeneficiariesSelect } from '../../beneficiaries/components/BeneficiariesSelect';
import { Comments } from '../../comments/components/Comments';
import { ListsSection } from '../../lists/components/ListsSection';
import { useListLinks } from '../../lists/api';
import { useCategoryItems } from '../../categories/hooks/use-category-items';
import { itemCreator } from '../../../components/settings/create-settings-item';
import { FormActions } from '../../../components/dialogs/FormActions';
import { LinksField } from '../../../components/inputs/LinksField';
import { DocumentsField } from '../../documents/components/DocumentsField';
import { inProjectTree } from '../../tasks/lib/task-links';
import { linkInputs } from '../../../lib/links';
import { ActionsMenu } from '../../../components/actions/ActionsMenu';
import { useConvertActivity } from '../hooks/use-convert-activity';
import { useSetBlockedRoutines, useSetSubRoutines } from '../hooks/use-routine-blocks';
import { useRoutineRowsActions } from './RoutineBulkBar';
import { rowMenuEntry } from '../../../components/data-table/selection/selection-actions';
import type { RowMenuEntry } from '../../../components/actions/ActionsMenu';
import { DeadTimesField } from '../../countdowns/components/DeadTimesField';
import { useCountdownMenuEntries } from '../../countdowns/hooks/use-saved-countdowns';
import { SavedCountdownsField } from '../../countdowns/components/SavedCountdownsField';
import { routinesKey } from '../../../api/query-keys';
import { routineCountdownItem } from '../lib/routine-countdowns';
import { formInheritance } from '../../../components/inheritance/form-inheritance';
import { InheritedField } from '../../../components/inheritance/InheritedField';
import { ROUTINE_FIELD_LABELS, ROUTINE_REPETITION_KEYS, routineParentName } from '../lib/routine-inheritance';

interface RoutineFormValues extends Record<string, unknown> {
  label: string;
  description: string;
  categoryIds: string[];
  priorityId: string | null;
  typeId: string | null;
  parentId: string | null;
  startDate: string;
  recurrence: Recurrence;
  fromTime: string | null;
  dueTime: string | null;
  slotCondition: SlotCondition | null;
  moments: RoutineSlot[];
  reminders: Reminder[];
  deadTimes: DeadTime[];
  cases: RoutineCase[];
  location: string;
  locationLat: number | null;
  locationLon: number | null;
  links: ItemLink[];
  /** Documents linked: of the library, and of its project tree (not inherited). */
  libraryDocumentIds: string[];
  projectResourceIds: string[];
  travelBefore: number;
  travelAfter: number;
  projectId: string | null;
  assigneeIds: string[];
  requiredIds: string[];
  relatedIds: string[];
  opensOn: RoutineOpens | null;
  /** Its own occurrences « supprimées » (exceptions `NONE`), edited with its repetition; its other exceptions apart. */
  exceptions: RoutineException[];
  beneficiaryIds: string[];
  beneficiaryRelationIds: string[];
  /** Fields it takes from its parent. */
  inheritedFields: RoutineInheritableField[];
}

/**
 * Keys of the form showing each inherited field of a sub-routine. Its exceptions are not among them: its own ones
 * (`exceptions`, its occurrences « supprimées » edited with its repetition) add to those it inherits, never replaced by them.
 */
const FORM_COLUMNS: Partial<Record<RoutineInheritableField, readonly (keyof RoutineFormValues & string)[]>> = {
  PROJECT: ['projectId'],
  CATEGORIES: ['categoryIds'],
  PRIORITY: ['priorityId'],
  ASSIGNEES: ['assigneeIds'],
  BENEFICIARIES: ['beneficiaryIds', 'beneficiaryRelationIds'],
  LOCATION: ['location', 'locationLat', 'locationLon'],
  START_DATE: ['startDate'],
  RECURRENCE: ['recurrence'],
  CASES: ['cases'],
  MOMENTS: ['moments', 'fromTime', 'dueTime'],
  SLOT_CONDITION: ['slotCondition'],
  OPENS_ON: ['opensOn'],
};

/** Empty values of the keys of the form holding no text (an id, a time, a point: none), as « Vider » leaves them. */
const EMPTIED: Partial<RoutineFormValues> = { projectId: null, priorityId: null, fromTime: null, dueTime: null, locationLat: null, locationLon: null, opensOn: null, slotCondition: null };

/** Fields of the form showing an inherited field. */
const FORM_FIELDS = Object.keys(FORM_COLUMNS) as RoutineInheritableField[];

/**
 * Fields of a new sub-routine inherited from its parent, until one is given a value or emptied: those of the form, and
 * its exceptions (its own ones, none at first, add to them: its occurrences « supprimées » in the form, the others
 * changed from the agenda).
 */
const NEW_SUB_ROUTINE_FIELDS: RoutineInheritableField[] = [...FORM_FIELDS, 'EXCEPTIONS'];

/**
 * Values of the inherited fields among values of the form (those of a parent).
 * @param {RoutineFormValues} values Values.
 * @returns {Partial<RoutineFormValues>} Values of its inherited fields.
 */
const pickParent = (values: RoutineFormValues): Partial<RoutineFormValues> => Object.fromEntries(FORM_FIELDS.flatMap((field) => (FORM_COLUMNS[field] ?? []).map((key) => [key, values[key]])));

/**
 * Values of the form of an existing routine (also those its panel follows in the cache).
 * @param {Routine} routine Routine.
 * @returns {RoutineFormValues} Values.
 */
function routineFormValues(routine: Routine): RoutineFormValues {
  return {
    label: routine.label,
    description: routine.description ?? '',
    categoryIds: routine.categoryIds,
    priorityId: routine.priorityId ?? null,
    typeId: routine.typeId ?? null,
    parentId: routine.parentId,
    startDate: routine.startDate,
    // A routine has no duration of its own (its moments have theirs): one saved before is left out.
    recurrence: { ...(ruleOf(routine) ?? DAILY), duration: null },
    fromTime: routine.fromTime ?? null,
    slotCondition: readSlotCondition(routine.slotCondition),
    moments: (routine.moments as RoutineSlot[] | undefined) ?? [{ fromTime: null, dueTime: null, optional: false }],
    reminders: readReminders(routine.reminders),
    deadTimes: readDeadTimes(routine.deadTimes),
    cases: (routine.cases as RoutineCase[] | undefined) ?? [],
    dueTime: routine.dueTime ?? null,
    location: routine.location ?? '',
    locationLat: routine.locationLat ?? null,
    locationLon: routine.locationLon ?? null,
    links: linkInputs(routine.links),
    libraryDocumentIds: routine.libraryDocumentIds,
    projectResourceIds: routine.projectResourceIds,
    travelBefore: routine.travelBefore ?? 0,
    travelAfter: routine.travelAfter ?? 0,
    projectId: routine.projectId,
    assigneeIds: routine.assigneeIds,
    requiredIds: routine.requiredIds,
    relatedIds: routine.relatedIds,
    beneficiaryIds: routine.beneficiaryIds,
    beneficiaryRelationIds: routine.beneficiaryRelationIds,
    opensOn: readOpens(routine.opensOn),
    exceptions: listedOf(routine),
    inheritedFields: routine.inheritedFields as RoutineInheritableField[],
  };
}

/**
 * Input of the API from the values of the form: « Ouverture » of its rule (its cases have theirs) dropped when it no
 * longer fits the repetition; the fields it inherits.
 * @param {RoutineFormValues} values Values.
 * @param {RoutineInheritableField[]} inheritedFields Fields still inherited.
 * @returns {RoutineInput} Input.
 */
function formInput(values: RoutineFormValues, inheritedFields: RoutineInheritableField[]): RoutineInput {
  // With cases, each case keeps its own; one not fitting the frequency is sent as it is (refused, its error said).
  const opensOn = values.cases.length ? null : values.opensOn;
  return { ...values, description: values.description || null, opensOn, inheritedFields };
}

/**
 * Fields of a routine saved on leaving them, in its panel: texts, numbers, its links and its place; its repetition once
 * a value is chosen or an hour, a number left (`RoutineRepetition`'s `onCommit`), never on each key typed.
 */
const ON_BLUR = ['label', 'description', 'links', 'location', 'locationLat', 'locationLon', 'travelBefore', 'travelAfter', ...ROUTINE_REPETITION_KEYS] as const;

export interface RoutineFormProps {
  /** Routine edited. */
  routine?: Routine;
  /** Parent of a new sub-routine (its category, rule and assignees are taken by default). */
  parent?: Routine;
  /** Category of a new routine. */
  categoryId?: string | null;
  /** Project of a new routine. */
  projectId?: string | null;
  /** « Première fois » of a new routine (the day it is added on). Optional. Default = today, or the first time of its parent when later. */
  startDate?: string;
  /** Occurrence open in the panel (chosen in the calendar), whose comments it shows; none: `panelOccurrence`. Optional. */
  occurrenceDate?: string | null;
  /** A new routine created as a draft (« Nouveau brouillon »). Optional. Default = active, or a draft under a draft parent. */
  draft?: boolean;
  onDone: () => void;
}

/**
 * Routine, laid out as the task and event panels (`DetailLayout`): its done switch, its label and its « … » menu, then
 * its project; on the left its description, « Relations » (parent routine, sub-routines, the routines it depends on,
 * those that depend on it — written in theirs — and those it is related to, of its project tree as the tasks), its repetition and the comments of the occurrence open;
 * on the right « Classement » (categories, priority and type, the lists of the tasks), « Parties prenantes », « Planification » (first time, dead
 * times, time tracked), « Lieu », « Alarmes » (reminders, saved timers) and « Ressources » (links, documents, lists). A new
 * routine is a form with « Créer »; an existing one saves each field as soon as it changes (texts and numbers on
 * leaving them, its repetition right in the panel once a value is chosen or a number left, `useFieldSave`), « Enregistrement… » / « Enregistré » in its header.
 * @param {RoutineFormProps} props Component props.
 * @returns {JSX.Element} Form.
 */
export function RoutineForm({ routine, parent, categoryId = null, projectId = null, startDate, occurrenceDate = null, draft = false, onDone }: RoutineFormProps) {
  const { data } = useRoutinesData();
  const { context } = useTaskContext();
  const { create, patch } = useRoutineMutations();
  const categoryItems = useCategoryItems('ROUTINES');
  const convert = useConvertActivity();
  const rowActionsOf = useRoutineRowsActions();
  const countdownEntries = useCountdownMenuEntries();
  const routines = data?.routines ?? [];
  const setBlocked = useSetBlockedRoutines(routines);
  const setSubRoutines = useSetSubRoutines();
  const base = useAppForm<RoutineFormValues>({
    initialValues: routine
      ? routineFormValues(routine)
      : {
          label: '',
          description: '',
          categoryIds: parent?.categoryIds ?? (categoryId ? [categoryId] : []),
          priorityId: parent?.priorityId ?? null,
          // Its type is its own (not inherited, as a sub-task's).
          typeId: null,
          parentId: parent?.id ?? null,
          startDate: startDate ?? (parent && parent.startDate > parisToday() ? parent.startDate : parisToday()),
          recurrence: (parent && ruleOf(parent)) ?? DAILY,
          fromTime: null,
          slotCondition: readSlotCondition(parent?.slotCondition),
          moments: (parent?.moments as RoutineSlot[] | undefined) ?? [{ fromTime: null, dueTime: null, optional: false }],
          reminders: [],
          deadTimes: [],
          cases: (parent?.cases as RoutineCase[] | undefined) ?? [],
          dueTime: null,
          location: '',
          locationLat: null,
          locationLon: null,
          // A new sub-routine takes no link of its parent (nor its place, nor its documents).
          links: [],
          libraryDocumentIds: [],
          projectResourceIds: [],
          travelBefore: 0,
          travelAfter: 0,
          projectId: parent?.projectId ?? projectId,
          assigneeIds: parent?.assigneeIds ?? [],
          requiredIds: [],
          relatedIds: [],
          beneficiaryIds: parent?.beneficiaryIds ?? [],
          beneficiaryRelationIds: parent?.beneficiaryRelationIds ?? [],
          opensOn: null,
          // Its own exceptions: none yet (those of its parent are inherited).
          exceptions: [],
          // A new sub-routine inherits from its parent: its values shown greyed (also sent; the API
          // computes its occurrences from its parent's while it inherits them).
          ...(parent && pickParent(routineFormValues(parent))),
          inheritedFields: parent ? NEW_SUB_ROUTINE_FIELDS : [],
        },
    schema: routineSchema,
  });
  // An existing routine: each field saved as soon as it changes, the routine of the cache followed.
  const current = routine && (routines.find((item) => item.id === routine.id) ?? routine);
  // Archived (elsewhere too, the panel open): read only.
  const readOnly = Boolean(current?.archived);
  /**
   * Values a sub-routine takes from a parent, as the form holds them (those the parent goes by); none without parent.
   * @param {string | null} parentId Parent.
   * @returns {Partial<RoutineFormValues> | null} Values.
   */
  const parentValuesOf = (parentId: string | null) => {
    const parentRow = parentId ? routines.find((item) => item.id === parentId) : undefined;
    return parentRow ? pickParent(routineFormValues(parentRow)) : null;
  };
  /**
   * Inheritance of the fields of the form: greyed while they hold the parent's values.
   * @param {RoutineFormValues} values Values.
   * @param {(patch: Partial<RoutineFormValues>, list: RoutineInheritableField[]) => void} apply Puts a change in the form.
   * @returns {FormInheritance<RoutineFormValues, RoutineInheritableField>} Inheritance.
   */
  const inheritanceOf = (values: RoutineFormValues, apply: (patch: Partial<RoutineFormValues>, list: RoutineInheritableField[]) => void = () => undefined) =>
    formInheritance({ values, columns: FORM_COLUMNS, parent: parentValuesOf(values.parentId), list: values.inheritedFields, apply, required: ROUTINE_REQUIRED_FIELDS, empty: EMPTIED });
  /**
   * Input of the API from values of the form, with the fields still inherited.
   * @param {RoutineFormValues} values Values.
   * @returns {RoutineInput} Input.
   */
  const inputOf = (values: RoutineFormValues) => formInput(values, inheritanceOf(values).inheritedFields(values));
  // Moves restored in the repetition modal: sent with the save of the repetition that follows, all or nothing.
  const restoredExceptions = useRef<string[]>([]);
  const { form, saving, commit, fieldProps } = useFieldSave(base, {
    // The fields changed only (`routinePatch`); the exceptions restored only with the save of the repetition (another field
    // saved before it does not take them).
    save: routine
      ? (changes) =>
          patch.mutateAsync({
            id: routine.id,
            input: { ...routinePatch(changes, current ?? routine), ...(ROUTINE_REPETITION_KEYS.some((key) => key in changes) && { restoredExceptions: restoredExceptions.current.splice(0) }) },
          })
      : null,
    schema: routineSchema,
    saved: current && routineFormValues(current),
    onBlur: ON_BLUR,
    readOnly,
    // Moved to another project tree: the links left out of it are removed, and told (as for a task transferred).
    onSaved: (result) => {
      const { removedLinks } = result as { removedLinks: number };
      if (removedLinks > 0) notifySuccess(`Routine déplacée.${removedLinksNote(removedLinks)}`);
    },
  });
  // Its fields greyed while inherited, « Vider » / « Rétablir l'héritage » saved at once in its panel: the values and
  // the list put in the form together, then saved in one save (the form saved field by field would save the list
  // first, with the values it had).
  const inheritance = inheritanceOf(form.values, (patch, list) => {
    base.setValues({ ...patch, inheritedFields: list });
    commit([...(Object.keys(patch) as (keyof RoutineFormValues & string)[]), 'inheritedFields']);
  });
  const parentName = routineParentName(form.values, new Map(routines.map((item) => [item.id, item])));
  /**
   * What an inherited field of the form shows (`InheritedField`).
   * @param {RoutineInheritableField} field Field.
   * @returns {object} Props.
   */
  const inherited = (field: RoutineInheritableField) => ({ ...inheritance.field(field), from: parentName, readOnly });
  // Neither the routine nor its sub-routines can be its parent; it cannot depend on itself.
  const excluded = routine ? subtreeOf(routines, routine.id) : new Set<string>();
  /**
   * Options of a select of routines, in tree order under their parent routine (greyed out when not offered).
   * @param {(item: Routine) => boolean} filter Routines offered (active ones only).
   * @returns {TreeOption[]} Options.
   */
  const routineOptions = (filter: (item: Routine) => boolean) => routineTreeOptions(routines, (item) => !item.archived && filter(item));
  /**
   * Options of a link with other routines (« Dépend de », « Relative à »): those of its project tree, not itself;
   * those linked already stay.
   * @param {string[]} linked Routines linked already.
   * @returns {TreeOption[]} Options.
   */
  const linkOptions = (linked: string[]) => routineTreeOptions(routines, context ? linkableRoutine(context, form.values.projectId, routine?.id ?? null, linked) : () => false);
  /**
   * Options of « Sous-routines »: the active routines that are neither this one nor one of its parents (no loop); its
   * sub-routines stay, archived ones too.
   * @param {Routine} parent Routine of the panel.
   * @returns {TreeOption[]} Options.
   */
  const subRoutineOptions = (parent: Routine) => {
    const above = new Set<string>([parent.id]);
    for (let id = parent.parentId; id && !above.has(id); id = routines.find((item) => item.id === id)?.parentId ?? null) above.add(id);
    return routineTreeOptions(routines, (item) => item.parentId === parent.id || (!item.archived && !above.has(item.id)));
  };

  /**
   * Its « … » menu, as the task's: « Ajouter une sous-routine », « Dupliquer », « Transformer en tâche » (refused with sub-routines),
   * « Archiver », « Supprimer » (the actions of its row, `useRoutineRowsActions`); archived: « Restaurer »,
   * « Supprimer »; then « Lancer » each of its dead times, for the occurrence open. Deleted or transformed,
   * its panel closes (`closeRoutinePanels`).
   * @param {Routine} item Routine of the panel (of the cache).
   * @returns {RowMenuEntry[]} Entries.
   */
  const menu = (item: Routine): RowMenuEntry[] => {
    const { duplicate, inheritance, archive, remove } = rowActionsOf([item]);
    if (item.archived) return [archive, remove].map(rowMenuEntry);
    return [
      addSubRoutineEntry(item),
      'divider',
      rowMenuEntry(duplicate),
      ...(item.parentId ? [rowMenuEntry(inheritance)] : []),
      convert.toTask(item, routines.some((other) => other.parentId === item.id)),
      rowMenuEntry(archive),
      rowMenuEntry(remove),
      ...countdownEntries(item, routineCountdownItem(item, occurrenceDate ?? panelOccurrence(item))),
    ];
  };

  // A new routine only: an existing one is saved field by field (Enter saves the text typed).
  // Under a draft parent, a draft (an active one is refused there).
  const handleSubmit = form.onSubmit((values) =>
    create.mutate({ ...inputOf(values), draft: draft || routines.some((item) => item.id === values.parentId && item.draft) }, formCallbacks(form, 'Routine créée.', onDone)),
  );

  // « Bloque »: the routines that depend on this one.
  const blocked = current ? blockedRoutineIds(routines, current.id) : [];
  const subRoutines = routine ? routines.filter((item) => item.parentId === routine.id) : [];
  const commentsDate = routine ? (occurrenceDate ?? panelOccurrence(routine)) : null;
  // « Ressources » counted from the query its lists section runs (the same one: loaded once).
  const { data: listLinks } = useListLinks(routine ? { routineId: routine.id } : null);
  // What each folded group shows after its title; a group with a field in error stays unfolded.
  const { values } = form;
  /**
   * Whether one of these fields is in error.
   * @param {...string} fields Fields of the group.
   * @returns {boolean} In error.
   */
  const invalid = (...fields: string[]) => hasFieldError(form.errors, fields);
  const summaries = {
    relations: (values.parentId ? 1 : 0) + subRoutines.length + values.requiredIds.length + blocked.length + values.relatedIds.length,
    ranking: [...summaryLabels(data?.routineCategories ?? [], values.categoryIds), ...summaryLabels(context?.priorities ?? [], [values.priorityId]), ...summaryLabels(context?.types ?? [], [values.typeId])],
    people: values.assigneeIds.length + values.beneficiaryIds.length + values.beneficiaryRelationIds.length,
    planning: [
      values.startDate && `Première fois ${fmt.day(values.startDate)}`,
      values.deadTimes.length > 0 && countOf(values.deadTimes.length, 'temps mort'),
      current && current.trackedSeconds > 0 && formatDuration(current.trackedSeconds),
    ],
    place: [values.location],
    resources: values.links.length + values.libraryDocumentIds.length + values.projectResourceIds.length + (routine ? (listLinks?.length ?? 0) : 0),
    alarms: alarmSummary(values.reminders, 'routine', current?.savedCountdownIds.length ?? 0),
  };
  // The fields of its « quand » and its place, with the inheritance of a sub-routine.
  const scheduleProps = { values: form.values, errors: form.errors, onChange: (changes: Partial<RoutineFormValues>) => form.setValues(changes), onCommit: commit };

  return (
    <form onSubmit={handleSubmit} noValidate>
      <DetailLayout
        readOnly={readOnly}
        status={
          current && (
            <Group h={36} wrap="nowrap">
              <RoutineDoneToggles routine={current} disabled={readOnly} />
              {/* Read only under an archived parent too (a draft is never archived with it). */}
              <DraftButton kind="ROUTINE" item={current} type="Routine" feminine readOnly={readOnly || archivedAbove(mapById(routines), current.id)} />
            </Group>
          )
        }
        title={form.getInputProps('label')}
        focusTitle={!routine}
        // Archived (read only), its menu still offers « Restaurer » and « Supprimer ».
        menu={current && <ActionsMenu about="la routine" items={menu(current)} variant="light" size="input-xs" />}
        project={
          context && (
            <InheritedField {...inherited('PROJECT')}>
              <ProjectSelect
                context={context}
                label="Projet"
                description="Facultatif : le temps chronométré sur la routine y est compté."
                placeholder="Aucun"
                clearable
                // The assignees stay: on saving, they are attached to the new project.
                {...form.getInputProps('projectId')}
              />
            </InheritedField>
          )
        }
        mentions={
          <>
            {routine && cancelledOn(routine, occurrenceDate) && <CancelledBadge feminine reason={cancelledOn(routine, occurrenceDate)?.reason} />}
            {readOnly && <ArchivedBadge feminine />}
          </>
        }
        saving={current && !readOnly ? saving : undefined}
        main={
          <>
            <FormDescription field={fieldProps('description')} commit={() => commit(['description'])} targets={context?.targetsFor(form.values.projectId) ?? NO_TARGETS} suggestions={context?.suggestionsFor(form.values.projectId) ?? NO_SUGGESTIONS} readOnly={readOnly} />
            <PanelGroup title={PANEL_GROUPS.relations} collapsible defaultExpanded={false} summary={summaries.relations} invalid={invalid('parentId', 'requiredIds', 'relatedIds')}>
              <Select
                label="Routine parente"
                placeholder="Aucune"
                clearable
                searchable
                {...treeSelectProps(routineOptions((item) => !excluded.has(item.id)))}
                {...form.getInputProps('parentId')}
                // A new parent: a new routine inherits every field from it, an existing one keeps inheriting what it
                // inherited (from the new one; the API makes its empty fields inherit).
                onChange={(parentId) => {
                  const next = parentValuesOf(parentId);
                  form.setValues({ parentId, ...(next ? {} : { inheritedFields: [] }) });
                  if (next) inheritance.adopt(next, routine ? (form.values.parentId ? form.values.inheritedFields : []) : NEW_SUB_ROUTINE_FIELDS);
                }}
              />
              {current && (
                <BatchMultiSelect
                  label="Sous-routines"
                  description="Routines rangées sous celle-ci : les choisir ici leur donne cette routine pour parente, les retirer les sort de toute parente."
                  placeholder={subRoutines.length ? undefined : 'Aucune'}
                  {...treeSelectProps(subRoutineOptions(current))}
                  searchable
                  clearable
                  value={subRoutines.map((item) => item.id)}
                  // Each pill opens the panel of its sub-routine.
                  onPillClick={(id) => {
                    const item = routines.find((other) => other.id === id);
                    if (item) openRoutineForm({ routine: item });
                  }}
                  // Written in the « Routine parente » of the routines chosen or removed, saved at once.
                  onChange={(next) =>
                    setSubRoutines(
                      current.id,
                      subRoutines.map((item) => item.id),
                      next,
                    )
                  }
                />
              )}
              <BatchMultiSelect
                label="Dépend de"
                description="Routines à faire avant : tant qu’elles ne sont pas cochées, celle-ci est en attente."
                placeholder={form.values.requiredIds.length ? undefined : 'Aucune'}
                {...treeSelectProps(linkOptions(form.values.requiredIds))}
                searchable
                clearable
                {...form.getInputProps('requiredIds')}
              />
              {current && (
                <BatchMultiSelect
                  label="Bloque"
                  description="Routines qui attendent celle-ci : les choisir ici leur ajoute la dépendance."
                  placeholder={blocked.length ? undefined : 'Aucune'}
                  {...treeSelectProps(linkOptions(blocked))}
                  searchable
                  clearable
                  value={blocked}
                  // Written in the « Dépend de » of the routines chosen or removed, saved at once.
                  onChange={(next) => setBlocked(blocked, next, [current.id])}
                />
              )}
              <BatchMultiSelect
                label="Relative à"
                description="Routines liées, sans ordre entre elles."
                placeholder={form.values.relatedIds.length ? undefined : 'Aucune'}
                {...treeSelectProps(linkOptions(form.values.relatedIds))}
                searchable
                clearable
                {...form.getInputProps('relatedIds')}
              />
            </PanelGroup>
            <PanelGroup>
              <RoutineRepetition {...scheduleProps} routine={current} onRestoreExceptions={(froms) => (restoredExceptions.current = [...froms])} inherited={{ from: parentName, state: inheritance.group(ROUTINE_REPETITION_FIELDS, ROUTINE_FIELD_LABELS), readOnly }} />
            </PanelGroup>
          </>
        }
        comments={
          routine &&
          commentsDate && (
            <PanelGroup title={`${PANEL_GROUPS.comments} du ${fmt.day(commentsDate)}`}>
              <Comments target="ROUTINE" id={routine.id} occurrenceDate={commentsDate} title={null} projectId={routine.projectId ?? null} readOnly={routine.archived} />
            </PanelGroup>
          )
        }
        side={
          <>
            <PanelGroup title={PANEL_GROUPS.ranking} collapsible summary={summaries.ranking} invalid={invalid('categoryIds', 'priorityId', 'typeId')}>
              <InheritedField {...inherited('CATEGORIES')}>
                <BatchMultiSelect
                  onCreate={itemCreator('Nouvelle catégorie', categoryItems, { tree: unarchived(data?.routineCategories ?? []) })}
                  label="Catégories"
                  placeholder={form.values.categoryIds.length ? undefined : 'Aucune'}
                  clearable
                  searchable
                  // Archived categories are no longer offered, but those of the routine stay.
                  {...treeSelectProps(categoryOptions(data?.routineCategories ?? [], undefined, unarchivedOffered(data?.routineCategories ?? [], form.values.categoryIds)))}
                  nothingFoundMessage="Aucune catégorie : tapez son libellé pour la créer"
                  {...form.getInputProps('categoryIds')}
                />
              </InheritedField>
              {context && (
                <>
                  <InheritedField {...inherited('PRIORITY')}>
                    <LabelSelect kind="priority" label="Priorité" labels={context.priorities} {...form.getInputProps('priorityId')} />
                  </InheritedField>
                  <LabelSelect kind="type" label="Type" labels={context.types} {...form.getInputProps('typeId')} />
                </>
              )}
            </PanelGroup>
            <PanelGroup title={PANEL_GROUPS.people} collapsible defaultExpanded={false} summary={summaries.people} invalid={invalid('assigneeIds', 'beneficiaryIds', 'beneficiaryRelationIds')}>
              {context && (
                <InheritedField {...inherited('ASSIGNEES')}>
                  <AssigneesSelect
                    // Of a project: its contributors only (the chosen assignees stay, even when the project changes).
                    contributors={context.assignableFor([form.values.projectId], form.values.assigneeIds)}
                    value={form.values.assigneeIds}
                    onChange={(ids) => form.setFieldValue('assigneeIds', ids)}
                    error={form.errors.assigneeIds as string | undefined}
                  />
                </InheritedField>
              )}
              <InheritedField {...inherited('BENEFICIARIES')}>
                <BeneficiariesSelect
                  value={{ beneficiaryIds: form.values.beneficiaryIds, beneficiaryRelationIds: form.values.beneficiaryRelationIds }}
                  onChange={(beneficiaries) => form.setValues({ ...beneficiaries })}
                />
              </InheritedField>
            </PanelGroup>
            <PanelGroup title={PANEL_GROUPS.planning} collapsible defaultExpanded={false} summary={summaries.planning} invalid={invalid('startDate', 'deadTimes')}>
              <InheritedField {...inherited('START_DATE')}>
                <DateField label="Première fois" required value={form.values.startDate || null} onChange={(date) => date && form.setFieldValue('startDate', date)} error={form.errors.startDate} />
              </InheritedField>
              <DeadTimesField
                value={form.values.deadTimes}
                onChange={(deadTimes) => form.setFieldValue('deadTimes', deadTimes)}
                item={current ? routineCountdownItem(current, occurrenceDate ?? panelOccurrence(current)) : null}
                disabled={readOnly}
              />
              {current && (
                <TrackedTime
                  seconds={current.trackedSeconds}
                  on={onRoutine(current.id)}
                  start={{ projectId: current.projectId, routineIds: [current.id], taskIds: [] }}
                  disabled={readOnly || current.draft}
                  hint={current.draft ? DRAFT_TIME_MESSAGE : undefined}
                />
              )}
            </PanelGroup>
            <PanelGroup title={PANEL_GROUPS.place} collapsible defaultExpanded={false} summary={summaries.place} invalid={invalid('location', 'locationLat', 'locationLon', 'travelBefore', 'travelAfter')}>
              <RoutinePlace {...scheduleProps} inherited={{ from: parentName, state: inheritance.field('LOCATION'), readOnly }} />
            </PanelGroup>
            <PanelGroup title={PANEL_GROUPS.alarms} collapsible defaultExpanded={false} summary={summaries.alarms} invalid={invalid('reminders')}>
              <RoutineReminders {...scheduleProps} />
              <SavedCountdownsField target="ROUTINE" id={current?.id ?? null} value={current?.savedCountdownIds ?? []} invalidate={[routinesKey]} readOnly={readOnly} />
            </PanelGroup>
            <PanelGroup title={PANEL_GROUPS.resources} collapsible defaultExpanded={false} summary={summaries.resources} invalid={invalid('links', 'libraryDocumentIds', 'projectResourceIds')}>
              <LinksField form={form} onRemoved={() => commit(['links'])} />
              <DocumentsField
                value={{ libraryDocumentIds: form.values.libraryDocumentIds, projectResourceIds: form.values.projectResourceIds }}
                projectId={form.values.projectId}
                inTree={context ? inProjectTree(context, form.values.projectId) : () => false}
                readOnly={readOnly}
                error={form.errors.libraryDocumentIds ?? form.errors.projectResourceIds}
                onChange={(documents) => form.setValues({ ...documents })}
              />
              {routine && <ListsSection owner={{ routineId: routine.id }} occurrenceDate={routine.currentDate || null} label={routine.label} />}
              {routine && commentsDate && <OccurrenceShopping routineId={routine.id} date={commentsDate} />}
            </PanelGroup>
          </>
        }
        footer={!routine && <FormActions onCancel={onDone} submitLabel="Créer" loading={create.isPending} />}
      />
    </form>
  );
}
