import type { ReactNode } from 'react';
import type { Recurrence, RuleChange } from '@ordo/shared';
import { ExceptionsList, type ExceptionEntry } from './ExceptionsList';
import { ruleDayAdding, ruleExceptionLines, withChange, withoutChange, withoutSkipped } from './exceptions';

/**
 * Exceptions of a single rule to change, in a repetition modal (event, alarm, treasury, invoicing): its « rien » days
 * and its occurrences cancelled or changed alone (`changed`), each restored, a moved one changed in its card
 * (`changeBody`); a « rien » one added on a day of the rule; the other exceptions of the item (an event's occurrences
 * cancelled or changed alone) among them.
 * @param {{ rule: Recurrence, onChange: (rule: Recurrence) => void, start: string, others?: readonly ExceptionEntry[], changeBody?: (change: RuleChange, onChange: (change: RuleChange) => void) => ReactNode }} props Rule edited, its change, its first day, other exceptions (optional), fields of an occurrence changed alone (optional: none, only restored).
 * @returns {JSX.Element} List.
 */
export function RuleExceptions({
  rule,
  onChange,
  start,
  others = [],
  changeBody,
}: {
  rule: Recurrence;
  onChange: (rule: Recurrence) => void;
  start: string;
  others?: readonly ExceptionEntry[];
  changeBody?: (change: RuleChange, onChange: (change: RuleChange) => void) => ReactNode;
}) {
  const changes = new Map((rule.changed ?? []).map((change) => [`change-${change.date}`, change]));
  const own = ruleExceptionLines(rule).map((line): ExceptionEntry => {
    const change = changes.get(line.key);
    if (!change) return { ...line, onRestore: () => onChange(withoutSkipped(rule, line.day)) };
    return { ...line, onRestore: () => onChange(withoutChange(rule, change.date)), body: change.cancelled || !changeBody ? undefined : changeBody(change, (next) => onChange(withChange(rule, next))) };
  });
  return <ExceptionsList entries={[...others, ...own]} add={ruleDayAdding(rule, start, onChange)} />;
}
