import { Checkbox, SimpleGrid } from '@mantine/core';
import type { CalendarBlockKind, CalendarViewConfig } from '@ordo/shared';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { LabeledField } from '../../../components/inputs/LabeledField';
import { toggledInList } from '../../../lib/sets';
import { blockFieldColumns, type BlockFieldColumns } from '../lib/block-fields';

/** Kinds of items whose blocks show fields, in the order of the settings, with their names. */
const KINDS: { kind: CalendarBlockKind; label: string }[] = [
  { kind: 'events', label: 'Évènements' },
  { kind: 'routines', label: 'Routines' },
  { kind: 'tasks', label: 'Tâches' },
];

interface CalendarBlockFieldsProps {
  /** Fields chosen, by kind. */
  value: CalendarViewConfig['blockFields'];
  /** Columns of the table of each kind (those of « Filtrer »). */
  columns: BlockFieldColumns;
  /** Kinds the view hides (their fields disabled). */
  hidden: { routines: boolean; tasks: boolean };
  /** Called with the fields chosen once a box is ticked or unticked, and the kind of the box. */
  onChange: (value: CalendarViewConfig['blockFields'], kind: CalendarBlockKind) => void;
  /** Title of the choices. Optional. Default = « Dans les encarts (semaine, jour) ». */
  label?: string;
  /** What they show. Optional. Default = the lines of a block, clipped by it. */
  description?: string;
}

/**
 * Fields shown under the label of the items, a list of boxes per kind (« Évènements », « Routines », « Tâches »): the
 * blocks of the week and the day of the agenda, the rows of « Ma journée »; the columns of its table that a block can
 * show (`blockFieldColumns`); a kind hidden has its boxes disabled; « Aucun champ. » while a kind has none (its
 * columns loading).
 * @param {CalendarBlockFieldsProps} props Component props.
 * @returns {JSX.Element} Choices.
 */
export function CalendarBlockFields({
  value,
  columns,
  hidden,
  onChange,
  label: title = 'Dans les encarts (semaine, jour)',
  description = 'Sous l’heure et le libellé, une ligne par valeur ; un encart trop court coupe ses lignes.',
}: CalendarBlockFieldsProps) {
  return (
    <LabeledField label={title} description={description} gap="sm">
      {KINDS.map(({ kind, label }) => {
        const offered = blockFieldColumns<never>(kind, columns[kind]);
        return (
          <LabeledField key={kind} label={label} gap="xs">
            {offered.length === 0 ? (
              <EmptyState compact message="Aucun champ." />
            ) : (
              <SimpleGrid cols={2} spacing="xs" verticalSpacing="xs">
                {offered.map((column) => (
                  <Checkbox
                    key={column.id}
                    label={column.label}
                    disabled={kind !== 'events' && hidden[kind]}
                    checked={value[kind].includes(column.id)}
                    onChange={(event) => onChange({ ...value, [kind]: toggledInList(value[kind], column.id, event.currentTarget.checked) }, kind)}
                  />
                ))}
              </SimpleGrid>
            )}
          </LabeledField>
        );
      })}
    </LabeledField>
  );
}
