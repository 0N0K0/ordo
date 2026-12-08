import { describe, expect, it } from 'vitest';
import { meetsCondition } from '../../src/tables/filter-match';
import { FILTER_OPERATORS, filterConditionSchemaFor, RELATIVE_PERIOD_OPERATORS, VALUELESS_OPERATORS, type FilterConditionOf } from '../../src/tables/filters';
import { RELATIVE_SPRINTS } from '../../src/tasks/task-columns';

/**
 * Condition on the month field.
 * @param {string} operator Operator.
 * @param {FilterConditionOf<string>['value']} [value] Value. Optional.
 * @returns {FilterConditionOf<string>} Condition.
 */
const onMonth = (operator: string, value?: FilterConditionOf<string>['value']): FilterConditionOf<string> => ({ type: 'condition', id: 'c', field: 'month', operator, value });

/**
 * Whether a month meets a condition, today given.
 * @param {FilterConditionOf<string>} condition Condition.
 * @param {string | null} month Month of the row (YYYY-MM), null for none.
 * @param {string} today Today (YYYY-MM-DD).
 * @returns {boolean} Met.
 */
const meets = (condition: FilterConditionOf<string>, month: string | null, today: string) => meetsCondition(condition, { kind: 'month', value: month }, today);

describe('meetsCondition: a month relative to the month of today', () => {
  it('the current, previous and next month, on the first and the last day of a month', () => {
    for (const today of ['2026-12-01', '2026-12-31']) {
      expect(meets(onMonth('current'), '2026-12', today)).toBe(true);
      expect(meets(onMonth('current'), '2026-11', today)).toBe(false);
      expect(meets(onMonth('previous'), '2026-11', today)).toBe(true);
      expect(meets(onMonth('previous'), '2026-10', today)).toBe(false);
      expect(meets(onMonth('next'), '2027-01', today)).toBe(true);
      expect(meets(onMonth('next'), '2026-12', today)).toBe(false);
    }
  });

  it('across a year: January follows December, December precedes January', () => {
    expect(meets(onMonth('previous'), '2025-12', '2026-01-01')).toBe(true);
    expect(meets(onMonth('next'), '2027-01', '2026-12-31')).toBe(true);
    expect(meets(onMonth('past'), '2025-12', '2026-01-15')).toBe(true);
    expect(meets(onMonth('future'), '2027-01', '2026-12-15')).toBe(true);
  });

  it('past and future: the months before and after the current one, not it', () => {
    expect(meets(onMonth('past'), '2026-11', '2026-12-01')).toBe(true);
    expect(meets(onMonth('past'), '2026-12', '2026-12-01')).toBe(false);
    expect(meets(onMonth('future'), '2027-03', '2026-12-31')).toBe(true);
    expect(meets(onMonth('future'), '2026-12', '2026-12-31')).toBe(false);
  });

  it('one of / none of the months chosen', () => {
    expect(meets(onMonth('in', ['2026-10', '2026-12']), '2026-12', '2026-12-08')).toBe(true);
    expect(meets(onMonth('in', ['2026-10']), '2026-12', '2026-12-08')).toBe(false);
    expect(meets(onMonth('notIn', ['2026-10']), '2026-12', '2026-12-08')).toBe(true);
    expect(meets(onMonth('notIn', ['2026-12']), '2026-12', '2026-12-08')).toBe(false);
  });

  it('a row without month: empty, in none of the months chosen nor any relative month', () => {
    expect(meets(onMonth('isEmpty'), null, '2026-12-08')).toBe(true);
    expect(meets(onMonth('isNotEmpty'), null, '2026-12-08')).toBe(false);
    expect(meets(onMonth('isNotEmpty'), '2026-12', '2026-12-08')).toBe(true);
    for (const operator of RELATIVE_PERIOD_OPERATORS) expect(meets(onMonth(operator), null, '2026-12-08')).toBe(false);
    expect(meets(onMonth('in', ['2026-12']), null, '2026-12-08')).toBe(false);
    expect(meets(onMonth('notIn', ['2026-12']), null, '2026-12-08')).toBe(true);
  });
});

describe('filterConditionSchemaFor: a condition on a month', () => {
  const schema = filterConditionSchemaFor({ month: 'month' }, {});

  it('the relative months take no value', () => {
    for (const operator of RELATIVE_PERIOD_OPERATORS) expect(schema.safeParse(onMonth(operator, null)).success).toBe(true);
  });

  it('one of / none of: at least one month, each YYYY-MM', () => {
    expect(schema.safeParse(onMonth('in', ['2026-11'])).success).toBe(true);
    expect(schema.safeParse(onMonth('notIn', ['2026-11', '2027-01'])).success).toBe(true);
    expect(schema.safeParse(onMonth('in', [])).success).toBe(false);
    expect(schema.safeParse(onMonth('in', ['2026-13'])).success).toBe(false);
    expect(schema.safeParse(onMonth('in', ['2026-11-01'])).success).toBe(false);
  });

  it('the operators of the other kinds are refused', () => {
    expect(schema.safeParse(onMonth('within', 'thisMonth')).success).toBe(false);
    expect(schema.safeParse(onMonth('allOf', ['2026-11'])).success).toBe(false);
  });
});

describe('the relative operators: one list for the sprints and the months', () => {
  it('both kinds offer them, and none takes a value', () => {
    expect(RELATIVE_SPRINTS).toEqual(RELATIVE_PERIOD_OPERATORS);
    for (const operator of RELATIVE_PERIOD_OPERATORS) {
      expect(FILTER_OPERATORS.sprint).toContain(operator);
      expect(FILTER_OPERATORS.month).toContain(operator);
      expect(VALUELESS_OPERATORS).toContain(operator);
    }
  });
});
