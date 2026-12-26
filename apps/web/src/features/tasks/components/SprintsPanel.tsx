import { withoutDrafts } from '../../../lib/drafts';
import { periodInWords } from '@ordo/shared';
import { PERIOD_STATES, periodState } from '../../../lib/periods';
import { SectionHeader } from '../../../components/page/SectionHeader';
import { PlanCard } from './PlanCard';
import { planCardActions } from './plan-card-actions';

import { ActionButton } from '../../../components/actions/ActionButton';
import { confirmPlanDelete } from './confirm-plan-delete';
import { leafEffort } from '../lib/task-effort';
import { TaskProgress } from './TaskProgress';
import { EmptyState } from '../../../components/feedback/EmptyState';

import { openFormPanel } from '../../../components/panels/panels';
import { Badge, Paper, Stack } from '@mantine/core';
import { addDays, daysBetween, sprintFormSchema, type SprintFormValues, sumOf } from '@ordo/shared';
import { PlusIcon, TimerIcon } from '@phosphor-icons/react';

import { useSetArchived } from '../../../hooks/use-set-archived';
import { useArchivedToggle } from '../../../hooks/use-archived-toggle';
import { unarchived } from '../../../lib/archive';
import { ShowArchivedSwitch } from '../../../components/filters/ShowArchivedSwitch';

import { FormDescription } from '../../../components/markdown/DescriptionSection';

import { parisToday } from '../../../lib/dates';
import { useAppForm } from '../../../hooks/use-app-form';
import { formCallbacks } from '../../../components/feedback/form-feedback';
import { useFieldSave } from '../../../hooks/use-field-save';
import { ON_ERROR } from '../../../components/feedback/notify';
import { useSprintMutations, type Sprint } from '../api';
import { NO_SUGGESTIONS, NO_TARGETS } from '../../../components/markdown/remark-references';
import { useTaskContext } from '../hooks/use-task-context';
import * as fmt from '../../../lib/format';

import { FormActions } from '../../../components/dialogs/FormActions';
import { formRange } from '../../../components/inputs/date-range';
import { PeriodField } from '../../../components/inputs/PeriodField';
import { DetailLayout } from '../../../components/panels/DetailLayout';

interface SprintFormProps {
  projectId: string;
  sprint?: Sprint;
  /** Proposed dates and name of a new sprint. */
  defaults: SprintFormValues;
  onDone: () => void;
}

/**
 * Values of the form of a sprint.
 * @param {Sprint} sprint Sprint.
 * @returns {SprintFormValues} Values.
 */
const sprintValues = (sprint: Sprint): SprintFormValues => ({ label: sprint.label, startDate: sprint.startDate, endDate: sprint.endDate, goal: sprint.goal ?? '' });

/**
 * Input of the API for the values of a sprint.
 * @param {SprintFormValues} values Values.
 * @returns {object} Input.
 */
const sprintInput = (values: SprintFormValues) => ({ label: values.label, startDate: values.startDate, endDate: values.endDate, goal: values.goal || null });

/**
 * Sprint form, in the side panel: a new sprint, created by its button; an existing one, saved field by field
 * (the fields changed only), read only once archived or in an archived project. Laid out by `DetailLayout`: its
 * label in the header; its period (required: it identifies the sprint) and its goal in the main column; no side.
 * @param {SprintFormProps} props Component props.
 * @returns {JSX.Element} Form.
 */
function SprintForm({ projectId, sprint, defaults, onDone }: SprintFormProps) {
  const { context } = useTaskContext();
  const { create, update } = useSprintMutations();
  const current = sprint && (context?.sprints.find((item) => item.id === sprint.id) ?? sprint);
  const readOnly = Boolean(current?.archived || context?.projectById.get(projectId)?.archived);
  const base = useAppForm<SprintFormValues>({ initialValues: sprint ? sprintValues(sprint) : defaults, schema: sprintFormSchema });
  const { form, saving, commit, fieldProps } = useFieldSave(base, {
    save: sprint ? (changes) => update.mutateAsync({ id: sprint.id, input: { ...changes, ...(changes.goal !== undefined && { goal: changes.goal || null }) } }) : null,
    schema: sprintFormSchema,
    saved: current && sprintValues(current),
    onBlur: ['label', 'goal'],
    readOnly,
  });

  // A new sprint only: an existing one is saved field by field (Enter saves the text typed).
  const handleSubmit = form.onSubmit((values) => create.mutate({ projectId, input: sprintInput(values) }, formCallbacks(form, 'Sprint créé.', onDone)));

  return (
    <form onSubmit={handleSubmit} noValidate>
      <DetailLayout
        title={form.getInputProps('label')}
        focusTitle
        readOnly={readOnly}
        saving={sprint && !readOnly ? saving : undefined}
        main={
          <>
            <PeriodField label="Période" required {...formRange(form, 'startDate', 'endDate')} />
            <FormDescription
              title="Objectif"
              what="l’objectif"
              field={fieldProps('goal')}
              commit={() => commit(['goal'])}
              targets={context?.targetsFor(sprint?.projectId ?? projectId) ?? NO_TARGETS}
              suggestions={context?.suggestionsFor(sprint?.projectId ?? projectId) ?? NO_SUGGESTIONS}
              readOnly={readOnly}
              error={form.errors.goal as string | undefined}
              onSubmitShortcut={() => (sprint ? commit(['goal']) : handleSubmit())}
            />
          </>
        }
        footer={!sprint && <FormActions onCancel={onDone} submitLabel="Créer le sprint" loading={create.isPending} />}
      />
    </form>
  );
}

/**
 * Sprints of a project: dates, state (coming, running, over), progress of their tasks in number and effort,
 * goal; create, edit, archive (hidden until « Afficher les archivés », read only), delete. A new sprint follows the last
 * one, for as long.
 * @param {{ projectId: string }} props Component props.
 * @returns {JSX.Element} Panel.
 */
export function SprintsPanel({ projectId }: { projectId: string }) {
  const { context } = useTaskContext();
  const { remove, update } = useSprintMutations();
  const setArchived = useSetArchived('SPRINT');
  const today = parisToday();
  // Every sprint of the project (a new one follows the last, archived or not); those shown.
  const sprints = (context?.sprints ?? []).filter((sprint) => sprint.projectId === projectId);
  const { shown, toggle: archivedToggle } = useArchivedToggle(sprints);
  if (!context) return null;
  const project = context.projectById.get(projectId);

  /**
   * Opens the sprint form.
   * @param {Sprint} [sprint] Sprint to edit. Optional.
   * @returns {void}
   */
  const openForm = (sprint?: Sprint) => {
    const last = sprints[sprints.length - 1];
    const length = last ? daysBetween(last.startDate, last.endDate) : 13;
    const start = last && last.endDate >= today ? addDays(last.endDate, 1) : today;
    const defaults = { label: `Sprint ${sprints.length + 1}`, startDate: start, endDate: addDays(start, length), goal: '' };
    openFormPanel(sprint ? 'Modifier le sprint' : 'Nouveau sprint', (close) => <SprintForm projectId={projectId} sprint={sprint} defaults={defaults} onDone={close} />);
  };

  /**
   * Asks for confirmation before deleting a sprint.
   * @param {Sprint} sprint Sprint.
   * @param {number} count Number of tasks in it.
   * @returns {void}
   */
  const confirmDelete = (sprint: Sprint, count: number) => {
    confirmPlanDelete({
      title: 'Supprimer le sprint',
      what: `Le sprint « ${sprint.label} »`,
      count,
      link: 'qui y sont planifiées',
      done: 'Sprint supprimé.',
      remove: () => remove.mutateAsync({ id: sprint.id }),
    });
  };

  return (
    <Stack gap="md">
      <SectionHeader
        description="Les sprints sont utilisables par les tâches du projet et de ses sous-projets."
        actions={
          <>
            <ShowArchivedSwitch {...archivedToggle} />
            <ActionButton icon={<PlusIcon aria-hidden />} onClick={() => openForm()} disabled={project?.archived}>
              Nouveau sprint
            </ActionButton>
          </>
        }
      />
      {shown.length === 0 ? (
        <EmptyState icon={<TimerIcon aria-hidden />} message="Aucun sprint pour ce projet." />
      ) : (
        shown.map((sprint) => {
          const tasks = unarchived(withoutDrafts(context.tasks)).filter((task) => task.sprintIds.includes(sprint.id));
          const done = tasks.filter((task) => context.isClosed(task));
          // Effort of the tasks without sub-tasks (a parent's effort is its sub-tasks').
          const effortOf = (items: typeof tasks) => sumOf(items, (task) => leafEffort(task, context));
          const effort = effortOf(tasks);
          const doneEffort = effortOf(done);
          const start = sprint.startDate;
          const end = sprint.endDate;
          const state = PERIOD_STATES[periodState(start, end, today)];
          const late = end < today && done.length < tasks.length;
          return (
            <Paper key={sprint.id} withBorder radius="md" p="md">
              <PlanCard
                icon={<TimerIcon aria-hidden />}
                title={sprint.label}
                archived={sprint.archived}
                badges={
                  <Badge size="sm" variant="light" color={state.color}>
                    {state.label}
                  </Badge>
                }
                late={late ? tasks.length - done.length : 0}
                dates={fmt.capitalize(periodInWords(start, end))}
                actions={planCardActions(sprint, {
                  type: 'Sprint',
                  locked: Boolean(project?.archived),
                  setArchived,
                  onEdit: () => openForm(sprint),
                  onDelete: () => confirmDelete(sprint, tasks.length),
                })}
                progress={
                  <TaskProgress
                    done={done.length}
                    total={tasks.length}
                    label={`Avancement du sprint ${sprint.label}`}
                    extra={effort > 0 && ` · effort ${fmt.number(doneEffort, 1)}/${fmt.number(effort, 1)}`}
                  />
                }
                description={sprint.goal}
                targets={context.targetsFor(sprint.projectId)}
                onDescription={
                  sprint.archived || project?.archived
                    ? undefined
                    : (goal) => update.mutate({ id: sprint.id, input: { goal } }, ON_ERROR)
                }
              />
            </Paper>
          );
        })
      )}
    </Stack>
  );
}
