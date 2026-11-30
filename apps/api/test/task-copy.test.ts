import { describe, expect, it } from 'vitest';
import { copiedTaskValues } from '../src/services/tasks/task-copy';

describe('copy of a task', () => {
  it('keeps its « Durée », and none when it has none', () => {
    const task = {
      description: null,
      projectId: null,
      statusId: null,
      priorityId: null,
      typeId: null,
      effort: null,
      duration: 45,
      startDate: null,
      endDate: null,
      deadline: null,
      minDate: null,
      location: null,
      locationLat: null,
      locationLon: null,
      links: [],
      reminders: [],
      deadTimes: [],
      slotCondition: { op: 'AND', children: [] },
      hours: { cases: [], exceptions: [] },
    };
    expect(copiedTaskValues(task).duration).toBe(45);
    expect(copiedTaskValues({ ...task, duration: null }).duration).toBeNull();
  });
});
