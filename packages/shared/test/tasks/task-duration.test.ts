import { describe, expect, it } from 'vitest';
import { taskDurationSchema, taskPanelFormSchema } from '../../src/tasks/tasks';
import { TASK_FIELD_INPUTS, TASK_INHERITABLE_FIELDS } from '../../src/tasks/task-inheritance';
import { momentsOfTaskDuration, taskDurationOfMoments } from '../../src/routines/conversion';
import { routineSlotSchema } from '../../src/routines/routines';

describe('« Durée » of a task', () => {
  it('1 minute to 24 hours, or none', () => {
    expect(taskDurationSchema.parse(null)).toBeNull();
    expect(taskDurationSchema.parse(1)).toBe(1);
    expect(taskDurationSchema.parse(1440)).toBe(1440);
    expect(taskDurationSchema.safeParse(0).error?.issues[0].message).toBe('Au moins 1 minute.');
    expect(taskDurationSchema.safeParse(1441).error?.issues[0].message).toBe('24 heures maximum.');
    expect(taskPanelFormSchema.safeParse({ label: 'Tâche', effort: '', duration: 90 }).success).toBe(true);
    expect(taskPanelFormSchema.safeParse({ label: 'Tâche', effort: '', duration: 0 }).success).toBe(false);
  });

  it('is not inherited: no inherited field gives it', () => {
    expect(Object.values(TASK_FIELD_INPUTS).flat()).not.toContain('duration');
    expect(TASK_INHERITABLE_FIELDS).not.toContain('DURATION');
  });

  it('task → routine: the « Durée » of its one moment, any time; none without', () => {
    const moments = momentsOfTaskDuration(45);
    expect(moments).toEqual([{ fromTime: null, dueTime: null, duration: 45, optional: false }]);
    expect(routineSlotSchema.parse(moments[0])).toEqual(moments[0]);
    expect(momentsOfTaskDuration(null)).toEqual([]);
  });

  it('routine → task: the « Durée » of its moment when it has only one; with several, lost', () => {
    expect(taskDurationOfMoments([{ duration: 45 }])).toBe(45);
    expect(taskDurationOfMoments([{}])).toBeNull();
    expect(taskDurationOfMoments([{ duration: 45 }, { duration: 30 }])).toBeNull();
    expect(taskDurationOfMoments([])).toBeNull();
    expect(taskDurationOfMoments(momentsOfTaskDuration(45))).toBe(45);
  });
});
