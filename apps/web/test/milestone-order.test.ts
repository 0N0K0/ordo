import { describe, expect, it } from 'vitest';
import { readMilestoneOrder } from '../src/features/tasks/lib/milestone-order';

describe('readMilestoneOrder', () => {
  it('reads a known order', () => {
    expect(readMilestoneOrder('"label"')).toBe('label');
    expect(readMilestoneOrder('"manual"')).toBe('manual');
  });

  it('reads any other value, or a value that is not JSON, as the order by due date', () => {
    expect(readMilestoneOrder('"title"')).toBe('dueDate');
    expect(readMilestoneOrder('not json')).toBe('dueDate');
  });
});
