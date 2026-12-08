import { isDeepStrictEqual } from 'node:util';
import { type AlarmInput, alarmInputSchema, formatOptionalDay, parseOptionalDay, subtreeOf } from '@ordo/shared';
import { prisma } from '../../db';
import { Prisma, type Alarm } from '../../generated/prisma/client';
import { clientError, parseInput } from '../../graphql/errors';
import { deleteOrNotFound, findOrNotFound } from '../core/lookup';
import { assertActive } from '../core/archive';
import { assertInProjectTree } from './time-entries';
import { repetitionData } from '../core/repetition';

/** Field and messages of the task of an alarm out of its project tree. */
const ALARM_TASK_MESSAGES = {
  field: 'taskId',
  noProject: 'Choisissez d’abord le projet de la tâche.',
  outside: 'La tâche doit appartenir au projet de l’alarme ou à ses sous-projets.',
};

/**
 * Checks the task of an alarm newly chosen (or kept while its project changes): it exists (« Tâche introuvable. »), is
 * not archived, and belongs to the project of the alarm, one of its sub-projects or to no project; without project,
 * only a task of no project (as the tasks of a time). The task it has stays valid while its project stays.
 * @param {{ projectId: string | null, taskId: string | null }} alarm Project and task given.
 * @param {Alarm | null} current Alarm changed (none: a new one).
 * @returns {Promise<void>}
 */
async function assertAlarmTask(alarm: { projectId: string | null; taskId: string | null }, current: Alarm | null): Promise<void> {
  if (!alarm.taskId || (alarm.taskId === current?.taskId && alarm.projectId === current.projectId)) return;
  if (alarm.taskId !== current?.taskId) await assertActive(prisma.task, alarm.taskId, 'Tâche', { field: 'taskId', missingField: 'taskId' });
  const subtree = alarm.projectId ? subtreeOf(await prisma.project.findMany({ select: { id: true, parentId: true } }), alarm.projectId) : null;
  await assertInProjectTree('task', [alarm.taskId], subtree, ALARM_TASK_MESSAGES);
}

/**
 * Validates an alarm and the project (not an archived one, unless the alarm already has it) or task it points to.
 * @param {AlarmInput} input Alarm input.
 * @param {Alarm | null} [current] Alarm saved (its project kept even archived, its exceptions when none are sent). Optional.
 * @returns {Promise<object>} Prisma data.
 */
async function parseAlarm(input: AlarmInput, current: Alarm | null = null) {
  const alarm = parseInput(alarmInputSchema, input);
  await assertActive(prisma.project, alarm.projectId, 'Projet', { keep: current?.projectId ?? null, field: 'projectId' });
  await assertAlarmTask(alarm, current);
  const tracking = alarm.type === 'TRACKING_DURATION';
  return {
    ...alarm,
    // Fields that do not apply to the type are cleared.
    startDate: tracking ? null : parseOptionalDay(alarm.startDate),
    time: tracking ? null : alarm.time,
    minutes: tracking ? alarm.minutes : null,
    // The common repetition (its rhythm alone) and its exceptions apart; none: once.
    ...repetitionData(tracking ? null : alarm.recurrence, alarm.exceptions, current?.exceptions, alarm.startDate),
  };
}

/**
 * Creates an alarm.
 * @param {AlarmInput} input Alarm input.
 * @returns {Promise<Alarm>} Created alarm.
 */
export async function createAlarm(input: AlarmInput): Promise<Alarm> {
  return prisma.alarm.create({ data: await parseAlarm(input) });
}

/** Columns of an alarm making its programming: one changed, it starts afresh (`lastFiredAt`). */
const PROGRAMMING = ['type', 'startDate', 'time', 'recurrence', 'exceptions', 'minutes', 'enabled'] as const;

/**
 * Changes some fields of an alarm (its panel, saved field by field): its fields as stored with those given (`undefined`:
 * unchanged; its exceptions kept unless given), checked as the whole alarm (`parseAlarm`); its programming changed, it
 * starts afresh (`lastFiredAt`).
 * @param {string} id Alarm id.
 * @param {Partial<AlarmInput>} changes Fields given.
 * @returns {Promise<Alarm>} Updated alarm.
 */
export async function patchAlarm(id: string, changes: Partial<AlarmInput>): Promise<Alarm> {
  const current = await findOrNotFound(prisma.alarm, id, 'Alarme');
  const stored: AlarmInput = {
    label: current.label,
    note: current.note,
    type: current.type,
    startDate: formatOptionalDay(current.startDate) as AlarmInput['startDate'],
    time: current.time,
    recurrence: current.recurrence as AlarmInput['recurrence'],
    minutes: current.minutes,
    projectId: current.projectId,
    taskId: current.taskId,
    enabled: current.enabled,
  };
  const given = Object.fromEntries(Object.entries(changes).filter(([, value]) => value !== undefined));
  const data = await parseAlarm({ ...stored, ...given } as AlarmInput, current);
  // Its programming changed (type, day, time, repetition, exceptions, minutes, turned on or off): it starts afresh, the
  // occurrences already past do not ring; its label, description, project or task change nothing of it.
  const reprogrammed = PROGRAMMING.some((key) => !isDeepStrictEqual(data[key] === Prisma.DbNull ? null : (data[key] ?? null), current[key] ?? null));
  return prisma.alarm.update({ where: { id }, data: { ...data, ...(reprogrammed && { lastFiredAt: new Date() }) } });
}

/**
 * Records that an alarm rang, so it does not ring again for the same occurrence.
 * @param {string} id Alarm id.
 * @param {Date} at Moment of the occurrence.
 * @returns {Promise<Alarm>} Updated alarm.
 */
export async function markAlarmFired(id: string, at: Date): Promise<Alarm> {
  const alarm = await findOrNotFound(prisma.alarm, id, 'Alarme');
  if (at.getTime() > Date.now() + 60_000) throw clientError('BAD_USER_INPUT', 'Moment invalide.');
  if (alarm.lastFiredAt && alarm.lastFiredAt >= at) return alarm;
  return prisma.alarm.update({ where: { id }, data: { lastFiredAt: at } });
}

/**
 * Deletes an alarm.
 * @param {string} id Alarm id.
 * @returns {Promise<void>}
 */
export async function deleteAlarm(id: string): Promise<void> {
  await deleteOrNotFound(prisma.alarm, id, 'Alarme');
}
