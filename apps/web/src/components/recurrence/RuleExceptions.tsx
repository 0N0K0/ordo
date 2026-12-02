import type { ReactNode } from 'react';
import { exceptionOn, ruleExceptions, withExceptions, type Recurrence, type RuleException, type RuleExceptionKind } from '@ordo/shared';
import type { ExceptionEntry } from './ExceptionsList';
import { changedRuleException, exceptionInWords, ruleChangeDetails, ruleDayAdding } from './exceptions';
import { PeriodExceptions } from './PeriodExceptions';

/** Kinds an exception of a rule may take by default: every one. */
const ALL_KINDS: readonly RuleExceptionKind[] = ['NONE', 'CANCELLED', 'MOVED'];

/**
 * Exceptions of a single rule to change, in a repetition modal (event, alarm, treasury, invoicing): every exception of
 * the rule (`PeriodExceptions`: a day or a period, its kind among those offered, its reason, what a « modifiée » one
 * changes in its card: `changeFields`), each restored; « Ajouter une exception » over a period, « Supprimer une
 * occurrence » a day of the rule; the other exceptions of the item (an event's occurrences cancelled or changed alone)
 * among them, their days taken.
 * @param {{ rule: Recurrence, onChange: (rule: Recurrence) => void, start: string, others?: readonly ExceptionEntry[], kinds?: readonly RuleExceptionKind[], changeFields?: (change: RuleException, onChange: (change: RuleException) => void) => ReactNode, movedOnDayOnly?: boolean }} props Rule edited, its change, its first day, other exceptions (optional), kinds offered (optional: all), fields of what a « modifiée » one changes (optional), « modifiée » on a single day only (optional: also on a period).
 * @returns {JSX.Element} List.
 */
export function RuleExceptions({
  rule,
  onChange,
  start,
  others = [],
  kinds = ALL_KINDS,
  changeFields,
  movedOnDayOnly = false,
}: {
  rule: Recurrence;
  onChange: (rule: Recurrence) => void;
  start: string;
  others?: readonly ExceptionEntry[];
  kinds?: readonly RuleExceptionKind[];
  changeFields?: (change: RuleException, onChange: (change: RuleException) => void) => ReactNode;
  movedOnDayOnly?: boolean;
}) {
  // A day already among the other exceptions (an occurrence cancelled or modified) is not offered to delete.
  const taken = others.filter((entry) => !entry.dayFree).map((entry) => ({ date: entry.day, to: entry.to }));
  const adding = ruleDayAdding(rule, start, onChange);
  return (
    <PeriodExceptions
      exceptions={ruleExceptions(rule)}
      onChange={(exceptions) => onChange(withExceptions(rule, exceptions))}
      text={(exception) => exceptionInWords(exception, ruleChangeDetails(exception))}
      kinds={kinds}
      changed={changedRuleException}
      changeFields={changeFields}
      others={others}
      taken={taken}
      onePerDays
      movedOnDayOnly={movedOnDayOnly}
      add={{ ...adding, isDay: (day) => !taken.some((item) => item.date <= day && day <= (item.to ?? item.date)) && !exceptionOn(rule, day) && adding.isDay(day) }}
    />
  );
}
