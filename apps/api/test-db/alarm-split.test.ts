import { beforeEach, describe, expect, it } from 'vitest';
import { alarmRule, DEFAULT_RECURRENCE, formatDay, occurrenceDates, storedExceptions, type Recurrence } from '@ordo/shared';
import { prisma } from '../src/db';
import { ALARM_SPLIT_CHANGED, createAlarm, patchAlarm, splitAlarm, undoAlarmSplit } from '../src/services/tasks/alarms';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { freshWorkspace } from './database';
import { projectFactory, taskFactory } from '../prisma/fixtures/factories';

// « Celle-ci et les suivantes » from an occurrence of an alarm (`docs/business-rules/activities/alarms.md`,
// « Occurrences »): one transaction stops the alarm before it and creates the new one from it.

let workspace: WorkspaceScope;

/** Every Monday, 5 times, from Monday 2 November 2026. */
const MONDAYS: Recurrence = { ...DEFAULT_RECURRENCE, weekdays: [1], count: 5 };

/**
 * Days an alarm stored rings on (its rule, from its first day), up to the end of January 2027.
 * @param {string} id Alarm.
 * @returns {Promise<string[]>} Days.
 */
async function ringDays(id: string): Promise<string[]> {
  const row = await runInWorkspace(workspace, () => prisma.alarm.findUniqueOrThrow({ where: { id } }));
  const start = formatDay(row.startDate!);
  return occurrenceDates(alarmRule({ ...row, startDate: start })!, start, start, '2027-01-31');
}

beforeEach(async () => {
  workspace = await freshWorkspace();
});

describe('« Celle-ci et les suivantes » d’une alarme', () => {
  it('ends the alarm before the occurrence and creates the next one with the remaining occurrences and their exceptions', async () => {
    const alarm = await runInWorkspace(workspace, async () => {
      const created = await createAlarm({ label: 'Pause', note: null, type: 'REMINDER', startDate: '2026-11-02', time: '10:00', recurrence: MONDAYS, minutes: null, projectId: null, taskId: null, enabled: true });
      return patchAlarm(created.id, {
        exceptions: [
          { date: '2026-11-09', kind: 'CANCELLED' },
          { date: '2026-11-30', kind: 'MOVED', time: '11:00' },
        ],
      });
    });
    const split = await runInWorkspace(workspace, () => splitAlarm(alarm.id, '2026-11-23'));
    expect(split.id).not.toBe(alarm.id);
    expect(await ringDays(alarm.id)).toEqual(['2026-11-02', '2026-11-09', '2026-11-16']);
    // 5 times, the cancelled one taking none: 2 before, 3 left.
    expect(await ringDays(split.id)).toEqual(['2026-11-23', '2026-11-30', '2026-12-07']);
    expect(split.exceptions).toEqual([{ date: '2026-11-30', kind: 'MOVED', time: '11:00' }]);
    expect(split).toMatchObject({ label: 'Pause', type: 'REMINDER', time: '10:00', enabled: true });
  });

  it('keeps its task and its project, archived since', async () => {
    const { alarm, project, task } = await runInWorkspace(workspace, async () => {
      const project = await projectFactory.create({ label: 'Rénovation' });
      const task = await taskFactory.create({ label: 'Devis', projectId: project.id });
      const alarm = await createAlarm({ label: 'Relancer', note: null, type: 'NOT_TRACKING', startDate: '2026-11-02', time: '09:00', recurrence: MONDAYS, minutes: null, projectId: project.id, taskId: task.id, enabled: true });
      await prisma.task.update({ where: { id: task.id }, data: { archivedAt: new Date() } });
      await prisma.project.update({ where: { id: project.id }, data: { archivedAt: new Date() } });
      return { alarm, project, task };
    });
    const split = await runInWorkspace(workspace, () => splitAlarm(alarm.id, '2026-11-16'));
    expect(split).toMatchObject({ type: 'NOT_TRACKING', projectId: project.id, taskId: task.id });
    expect(await ringDays(split.id)).toEqual(['2026-11-16', '2026-11-23', '2026-11-30']);
  });

  it('on its first occurrence: the alarm itself, nothing created', async () => {
    const alarm = await runInWorkspace(workspace, () =>
      createAlarm({ label: 'Pause', note: null, type: 'REMINDER', startDate: '2026-11-02', time: '10:00', recurrence: MONDAYS, minutes: null, projectId: null, taskId: null, enabled: true }),
    );
    const same = await runInWorkspace(workspace, () => splitAlarm(alarm.id, '2026-11-02'));
    expect(same.id).toBe(alarm.id);
    expect(await runInWorkspace(workspace, () => prisma.alarm.count())).toBe(1);
  });

  it('undone: the alarm as it was, the new one deleted; refused once the new one changed', async () => {
    const alarm = await runInWorkspace(workspace, async () => {
      const created = await createAlarm({ label: 'Pause', note: null, type: 'REMINDER', startDate: '2026-11-02', time: '10:00', recurrence: MONDAYS, minutes: null, projectId: null, taskId: null, enabled: true });
      return patchAlarm(created.id, { exceptions: [{ date: '2026-11-09', to: '2026-11-23', kind: 'CANCELLED' }] });
    });
    const previous = { recurrence: alarm.recurrence as Recurrence, exceptions: storedExceptions(alarm.exceptions) };
    const days = await ringDays(alarm.id);
    const changed = await runInWorkspace(workspace, async () => {
      const split = await splitAlarm(alarm.id, '2026-11-16');
      await patchAlarm(split.id, { time: '10:30' });
      return split;
    });
    await expect(runInWorkspace(workspace, () => undoAlarmSplit(alarm.id, changed.id, '2026-11-16', previous))).rejects.toThrow(ALARM_SPLIT_CHANGED);
    const split = await runInWorkspace(workspace, async () => {
      await prisma.alarm.delete({ where: { id: changed.id } });
      await patchAlarm(alarm.id, previous);
      return splitAlarm(alarm.id, '2026-11-16');
    });
    const restored = await runInWorkspace(workspace, () => undoAlarmSplit(alarm.id, split.id, '2026-11-16', previous));
    expect(restored.exceptions).toEqual(alarm.exceptions);
    expect(await ringDays(alarm.id)).toEqual(days);
    expect(await runInWorkspace(workspace, () => prisma.alarm.count())).toBe(1);
  });
});
