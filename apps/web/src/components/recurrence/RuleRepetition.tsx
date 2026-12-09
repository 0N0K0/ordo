import { Stack } from '@mantine/core';
import type { Recurrence, RecurrenceFrequency } from '@ordo/shared';
import { RuleEditor } from './RepetitionEditor';
import { ExceptionsSummary } from './ExceptionsSummary';
import { ruleExceptionLines, type ExceptionLine } from './exceptions';

interface RuleRepetitionProps {
  rule: Recurrence | null;
  onChange: (rule: Recurrence | null) => void;
  /** After a choice, or a number left; and once its exceptions are applied: a panel saved field by field saves then. Optional. */
  onCommit?: () => void;
  /** First day the rule repeats from. */
  start: string;
  /** Weekdays and even / odd weeks offered. Optional. Default = true. */
  weekly?: boolean;
  /** « Ne se répète pas » offered. Optional. Default = true. */
  allowNone?: boolean;
  /** Frequencies offered (the rule's own always kept). Optional. Default = all. */
  frequencies?: readonly RecurrenceFrequency[];
  /** Opens its exceptions in their modal (`openRuleExceptions`, with what the item offers), applied by `onApply`. */
  openExceptions: (rule: Recurrence, onApply: (rule: Recurrence) => void) => void;
  /** Other exceptions summed up with its own, changed elsewhere (a forecast's occurrences realized). Optional. */
  others?: readonly ExceptionLine[];
}

/**
 * Repetition made of a single rule, right in a form (no modal), the same for an alarm, a forecast and a recurring
 * invoice: the rule (`RuleEditor`), then its exceptions summed up under it (`ExceptionsSummary`, « Aucune exception »
 * when none; with the other ones changed elsewhere, `others`), « Modifier les exceptions » opening their modal; once
 * applied, they are given and committed.
 * @param {RuleRepetitionProps} props Component props.
 * @returns {JSX.Element} Fields.
 */
export function RuleRepetition({ rule, onChange, onCommit, start, weekly, allowNone, frequencies, openExceptions, others = [] }: RuleRepetitionProps) {
  return (
    <Stack gap="sm">
      <RuleEditor rule={rule} onChange={onChange} onCommit={onCommit} start={start} weekly={weekly} allowNone={allowNone} frequencies={frequencies} />
      {rule && (
        <ExceptionsSummary
          lines={[...ruleExceptionLines(rule), ...others]}
          showEmpty
          onEdit={() =>
            openExceptions(rule, (next) => {
              onChange(next);
              onCommit?.();
            })
          }
        />
      )}
    </Stack>
  );
}
