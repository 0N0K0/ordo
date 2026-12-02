import { unarchived } from '../../../lib/archive';
import { EditableMultiSelect } from '../../../components/data-table/cells/EditableCells';
import { PersonAvatar } from '../../../components/people/people-rows';
import { EditableSelect } from '../../../components/data-table/cells/EditableCells';
import { treeSelectProps } from '../../../components/tree/tree-select';
import type { TaskContext } from '../hooks/use-task-context';
import { listDiff } from '../../../components/data-table/selection/bulk-edit';
import { personOptionRenderer } from '../../../components/people/person-option';
import { idsOfKind, parsePersonKey, personKey } from '../../../components/people/people-keys';
import { usePeopleOptions } from '../../../components/people/people-options';
import type { ColumnChoice } from '../../../components/data-table/table/data-table';

interface AssigneesCellProps {
  /** Assignees of the row. */
  value: string[];
  /** Project of the row: its contributors are offered (none: everyone). */
  projectId: string | null;
  /** Projects of the rows edited at once (a selection): only the contributors of all of them are offered. Optional. */
  projectIds?: (string | null)[];
  context: TaskContext;
  label: string;
  readOnly?: boolean;
  /**
   * Relations an event can be assigned too (people out of the team or household): those of the row, and those offered
   * (`relationChoices`: without contributor; the archived ones offered only when chosen). Optional. Default = none (a task).
   */
  relations?: { ids: readonly string[]; offered: readonly ColumnChoice[]; names: ReadonlyMap<string, string> };
  /**
   * Saves the assignees chosen, with those added and removed (a selection gets the same additions and removals), and the
   * relations chosen (with `relations`).
   * @param {string[]} assigneeIds Assignees chosen.
   * @param {{ added: string[], removed: string[] }} changes Assignees added and removed.
   * @param {string[]} relationIds Relations chosen (none without `relations`).
   * @returns {void}
   */
  onSave: (assigneeIds: string[], changes: { added: string[]; removed: string[] }, relationIds: string[]) => void;
}

/**
 * Assignees cell (tasks, routines, events): the assignees one under the other with their avatar; a click opens the
 * multi-select of the contributors of the project (the current assignees stay offered), and of the relations for an
 * event (`relations`, with their initials).
 * @param {AssigneesCellProps} props Component props.
 * @returns {JSX.Element} Cell.
 */
export function AssigneesCell({ value, projectId, projectIds, context, label, readOnly = false, relations, onSave }: AssigneesCellProps) {
  // Relations of an event, by their people key (« r:<id> »), after its contributors.
  const relationKeys = (relations?.ids ?? []).map((id) => personKey('relation', id));
  const chosen = [...value, ...relationKeys];
  // The archived ones offered only when chosen; one chosen that is not offered (linked to a contributor since) stays.
  const offered = unarchived(relations?.offered ?? [], relationKeys, (choice) => choice.value).map(({ value: key, label: name }) => ({ value: key, label: name }));
  const kept = (relations?.ids ?? []).flatMap((id) => {
    const key = personKey('relation', id);
    const name = relations?.names.get(id);
    return name && !offered.some((option) => option.value === key) ? [{ value: key, label: name }] : [];
  });
  const relationOptions = [...offered, ...kept];
  const contributorOptions = context.assignableFor(projectIds ?? [projectId], value).map((contributor) => ({ value: contributor.id, label: context.contributorName(contributor) }));
  const buildOptions = usePeopleOptions();
  return (
    <EditableMultiSelect
      label={label}
      readOnly={readOnly}
      value={chosen}
      items={[
        ...value.flatMap((id) => {
          const contributor = context.contributorById.get(id);
          return contributor ? [{ id, label: context.contributorName(contributor), icon: <PersonAvatar name={contributor.name} avatarUrl={contributor.avatarUrl} /> }] : [];
        }),
        // A relation: its initials.
        ...(relations?.ids ?? []).flatMap((id) => {
          const name = relations?.names.get(id);
          return name ? [{ id: personKey('relation', id), label: name, icon: <PersonAvatar name={name} /> }] : [];
        }),
      ]}
      // With relations (an event): grouped as in the form of the event, « Contributeurs » then « Relations » / « Proches ».
      data={relations ? buildOptions(contributorOptions, relationOptions) : contributorOptions}
      renderOption={personOptionRenderer(context.contributorById, { handle: false })}
      onSave={(keys) => {
        const assigneeIds = keys.filter((key) => parsePersonKey(key)?.kind !== 'relation');
        onSave(assigneeIds, listDiff(value, assigneeIds), idsOfKind(keys, 'relation'));
      }}
    />
  );
}

interface ProjectCellProps {
  value: string | null;
  context: TaskContext;
  label: string;
  /** Shown without a project. Optional. Default = « — ». */
  placeholder?: string;
  readOnly?: boolean;
  onSave: (projectId: string | null) => void;
}

/**
 * Project cell (tasks, routines): one of the projects in their tree (archived ones left out, but the current one), or
 * none.
 * @param {ProjectCellProps} props Component props.
 * @returns {JSX.Element} Cell.
 */
export function ProjectCell({ value, context, label, placeholder, readOnly = false, onSave }: ProjectCellProps) {
  const options = context.projectOptions(unarchived(context.projects, value));
  return <EditableSelect value={value} label={label} nullable placeholder={placeholder} readOnly={readOnly} nothingFoundMessage="Aucun projet" {...treeSelectProps(options)} onSave={onSave} />;
}
