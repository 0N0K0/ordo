import { exceptionOverlapError, ruleExceptions, type Recurrence, type RuleException, type RuleExceptionKind } from '@ordo/shared';
import type { ReactNode } from 'react';
import * as fmt from '../../lib/format';
import { describeRecurrence } from './describe-recurrence';
import { RuleEditor } from './RepetitionEditor';
import { RepetitionField } from './RepetitionField';
import { RuleExceptions } from './RuleExceptions';
import { ruleExceptionLines } from './exceptions';
import { LabeledField } from '../inputs/LabeledField';
import { Stack } from '@mantine/core';

interface RuleFieldProps {
  value: Recurrence | null;
  onChange: (value: Recurrence | null) => void;
  /** First date the rule repeats from. */
  start: string;
  /** Label of the field. Optional. Default = « Répétition ». */
  label?: string;
  /** Help under the label. Optional. */
  description?: string;
  /** Error under the field. Optional. */
  error?: string;
  /** A rule is required (« Ne se répète pas » not offered). Optional. */
  required?: boolean;
  /** Weekdays and even / odd weeks offered. Optional. Default = true. */
  weekly?: boolean;
  /** Kinds an exception may take. Optional. Default = « supprimée » only. */
  kinds?: readonly RuleExceptionKind[];
  /** Fields of what an exception « modifiée » changes (an amount…). Optional. */
  changeFields?: (change: RuleException, onChange: (change: RuleException) => void) => ReactNode;
}

/** Kinds of the exceptions of a rule by default: « supprimée ». */
const DELETED_ONLY: readonly RuleExceptionKind[] = ['NONE'];

/**
 * Repetition made of a single rule, without times (treasury, invoicing): the common repetition field and editor, its
 * exceptions (the kinds offered, what a « modifiée » one changes) summed up under it and changed in its modal
 * (`RuleExceptions`), applied only without two on one day.
 * @param {RuleFieldProps} props Component props.
 * @returns {JSX.Element} Field.
 */
export function RuleField({ value, onChange, start, label, description, error, required, weekly = true, kinds = DELETED_ONLY, changeFields }: RuleFieldProps) {
  return (
    <RepetitionField
      label={label}
      description={description}
      error={error}
      required={required}
      value={value}
      onChange={onChange}
      valid={(draft) => (!required || draft !== null) && !exceptionOverlapError(ruleExceptions(draft))}
      describe={(rule) => (rule ? [fmt.capitalize(describeRecurrence(rule, start, weekly))] : [])}
      exceptions={(rule) => ruleExceptionLines(rule)}
      editor={(draft, setDraft) => (
        <Stack gap="md">
          <RuleEditor rule={draft} onChange={setDraft} start={start} weekly={weekly} allowNone={!required} />
          {draft && (
            <LabeledField label="Exceptions">
              <RuleExceptions rule={draft} onChange={setDraft} start={start} kinds={kinds} changeFields={changeFields} />
            </LabeledField>
          )}
        </Stack>
      )}
    />
  );
}
