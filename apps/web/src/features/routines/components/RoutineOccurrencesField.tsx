import { Group, Select, Text } from '@mantine/core';
import { addDays } from '@ordo/shared';
import { useState } from 'react';
import { RemoveButton } from '../../../components/actions/RemoveButton';
import { LabeledField } from '../../../components/inputs/LabeledField';
import { parisToday } from '../../../lib/dates';
import * as fmt from '../../../lib/format';
import { unarchived } from '../../../lib/archive';
import { useRoutineOccurrenceDays, useRoutinesData } from '../api';
import { routineLinkKey } from '../../calendar/lib/event-input';

/** Occurrence of a routine: the routine, and the day that identifies the occurrence. */
export interface RoutineOccurrenceValue {
  routineId: string;
  date: string;
}

/** Days before and after today the occurrences of a routine are offered in. */
const OFFERED_DAYS = { before: 365, after: 730 };

interface RoutineOccurrencesFieldProps {
  label: string;
  /** Help under the label. Optional. */
  description?: string;
  value: readonly RoutineOccurrenceValue[];
  onChange: (value: RoutineOccurrenceValue[]) => void;
  /** Error under the field. Optional. */
  error?: string;
  /** Read only (nothing added nor removed). Optional. Default = false. */
  readOnly?: boolean;
}

/**
 * Occurrences of routines an item is for (a shopping list « Achats de Noël » for that year's « Noël »): each its
 * routine and its day, removed by its cross; another one added by choosing a routine (not archived), then one of its
 * occurrences (a year before today to two years after, the next one first offered), added at once.
 * @param {RoutineOccurrencesFieldProps} props Component props.
 * @returns {JSX.Element} Field.
 */
export function RoutineOccurrencesField({ label, description, value, onChange, error, readOnly = false }: RoutineOccurrencesFieldProps) {
  const { data } = useRoutinesData();
  const routines = data?.routines ?? [];
  const [routineId, setRoutineId] = useState<string | null>(null);
  const today = parisToday();
  const { data: days } = useRoutineOccurrenceDays(routineId, { from: addDays(today, -OFFERED_DAYS.before), to: addDays(today, OFFERED_DAYS.after) });
  const routineLabel = (id: string) => routines.find((routine) => routine.id === id)?.label ?? '';
  const taken = new Set(value.filter((link) => link.routineId === routineId).map((link) => link.date));
  // The next occurrence first, then the later ones, then the earlier ones (latest first).
  const offered = [...(days ?? []).filter((day) => day >= today), ...(days ?? []).filter((day) => day < today).reverse()].filter((day) => !taken.has(day));
  return (
    <LabeledField label={label} description={description} error={error}>
      {value.length === 0 && (
        <Text size="sm" c="dimmed">
          Aucune
        </Text>
      )}
      {value.map((link) => (
        <Group key={routineLinkKey(link)} gap="xs" wrap="nowrap">
          <Text size="sm" style={{ flex: 1 }} truncate>
            {routineLabel(link.routineId)} · {fmt.day(link.date)}
          </Text>
          {!readOnly && (
            <RemoveButton
              variant="field"
              label="Retirer"
              item={`${routineLabel(link.routineId)} du ${fmt.day(link.date)}`}
              onClick={() => onChange(value.filter((other) => other !== link))}
            />
          )}
        </Group>
      ))}
      {!readOnly && (
        <Group gap="xs" grow>
          <Select
            size="xs"
            placeholder="Routine"
            aria-label="Routine"
            searchable
            clearable
            nothingFoundMessage="Aucune routine"
            data={unarchived(routines).map((routine) => ({ value: routine.id, label: routine.label }))}
            value={routineId}
            onChange={setRoutineId}
          />
          <Select
            size="xs"
            placeholder="Occurrence"
            aria-label="Occurrence"
            searchable
            disabled={!routineId}
            nothingFoundMessage="Aucune occurrence"
            data={offered.map((day) => ({ value: day, label: fmt.dayLong(day) }))}
            value={null}
            onChange={(day) => {
              if (!day || !routineId) return;
              onChange([...value, { routineId, date: day }]);
              setRoutineId(null);
            }}
          />
        </Group>
      )}
    </LabeledField>
  );
}
