import type { ReactNode } from 'react';
import { exceptionsOfKind, withException, withoutException, type Recurrence, type RuleException } from '@ordo/shared';
import { ExceptionsList, type ExceptionEntry } from './ExceptionsList';
import { ruleDayAdding, ruleExceptionLines } from './exceptions';

/**
 * Exceptions of a single rule to change, in a repetition modal (event, alarm, treasury, invoicing): its « rien » days
 * and its occurrences cancelled or changed alone, each restored, a moved one changed in its card
 * (`changeBody`); a « rien » one added on a day of the rule; the other exceptions of the item (an event's occurrences
 * cancelled or changed alone) among them, their days not offered to delete (one is changed in its card).
 * @param {{ rule: Recurrence, onChange: (rule: Recurrence) => void, start: string, others?: readonly ExceptionEntry[], changeBody?: (change: RuleException, onChange: (change: RuleException) => void) => ReactNode }} props Rule edited, its change, its first day, other exceptions (optional), fields of an occurrence changed alone (optional: none, only restored).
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
  changeBody?: (change: RuleException, onChange: (change: RuleException) => void) => ReactNode;
}) {
  // A day already among the other exceptions (an occurrence cancelled or modified) is not offered to delete.
  const taken = new Set(others.map((entry) => entry.day));
  const adding = ruleDayAdding(rule, start, onChange);
  const changes = new Map(exceptionsOfKind(rule, 'CANCELLED', 'MOVED').map((change) => [`change-${change.date}`, change]));
  const own = ruleExceptionLines(rule).map((line): ExceptionEntry => {
    const change = changes.get(line.key);
    const onRestore = () => onChange(withoutException(rule, line.day, line.to));
    if (!change) return { ...line, onRestore };
    return { ...line, onRestore, body: change.kind === 'CANCELLED' || !changeBody ? undefined : changeBody(change, (next) => onChange(withException(rule, next))) };
  });
  return <ExceptionsList entries={[...others, ...own]} add={{ ...adding, isDay: (day) => !taken.has(day) && adding.isDay(day) }} />;
}
