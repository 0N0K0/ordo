import { describe, expect, it } from 'vitest';
import type { SlotCondition } from '@ordo/shared';
import { describeSlotCondition } from '../src/features/calendar/lib/slot-condition-text';

// A condition on calendar schedules in words (`describeSlotCondition`), as the hours it allows are computed: a choice
// that allows anywhere makes its « ou » allow anywhere.

const names = new Map([['a', 'Atelier']]);
const onA = { type: 'condition' as const, id: 'c', field: 'schedules' as const, operator: 'in' as const, value: ['a'] };
const empty = { type: 'group' as const, id: 'g', combinator: 'and' as const, children: [] };

describe('describeSlotCondition', () => {
  it('writes the schedules of a condition', () => {
    expect(describeSlotCondition({ type: 'group', id: 'root', combinator: 'and', children: [onA] } as SlotCondition, names)).toBe('sur « Atelier »');
  });

  it('writes nothing (any time) for a « ou » with an empty group', () => {
    expect(describeSlotCondition({ type: 'group', id: 'root', combinator: 'or', children: [empty, onA] } as SlotCondition, names)).toBe('');
  });

  it('leaves an empty group out of a « et »', () => {
    expect(describeSlotCondition({ type: 'group', id: 'root', combinator: 'and', children: [empty, onA] } as SlotCondition, names)).toBe('sur « Atelier »');
  });
});
