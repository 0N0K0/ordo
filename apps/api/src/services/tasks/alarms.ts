import { type AlarmInput, alarmInputSchema, parseOptionalDay } from '@ordo/shared';
import { prisma } from '../../db';
import { type Alarm } from '../../generated/prisma/client';
import { clientError, parseInput } from '../../graphql/errors';
import { assertExists, deleteOrNotFound, findOrNotFound } from '../core/lookup';
import { assertActive } from '../core/archive';
import { repetitionData } from '../core/repetition';

/**
 * Validates an alarm and the project (not an archived one, unless the alarm already has it) or task it points to.
 * @param {AlarmInput} input Alarm input.
 * @param {Alarm | null} [current] Alarm saved (its project kept even archived, its exceptions when none are sent). Optional.
 * @returns {Promise<object>} Prisma data.
 */
async function parseAlarm(input: AlarmInput, current: Alarm | null = null) {
  const alarm = parseInput(alarmInputSchema, input);
  await assertActive(prisma.project, alarm.projectId, 'Projet', { keep: current?.projectId ?? null, field: 'projectId' });
  await assertExists(prisma.task, alarm.taskId, 'Tâche');
  const tracking = alarm.type === 'TRACKING_DURATION';
  return {
    ...alarm,
    // Fields that do not apply to the type are cleared.
    startDate: tracking ? null : parseOptionalDay(alarm.startDate),
    time: tracking ? null : alarm.time,
    endDate: tracking ? null : parseOptionalDay(alarm.endDate),
    minutes: tracking ? alarm.minutes : null,
    weekdays: alarm.frequency === 'WEEKLY' ? [...new Set(alarm.weekdays)].sort() : [],
    // The common repetition (its rhythm alone) and its exceptions apart; none: once (or, for an alarm saved before it,
    // its former fields).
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

/**
 * Replaces an alarm's fields. A changed schedule starts afresh: occurrences already past do not ring.
 * @param {string} id Alarm id.
 * @param {AlarmInput} input Alarm input.
 * @returns {Promise<Alarm>} Updated alarm.
 */
export async function updateAlarm(id: string, input: AlarmInput): Promise<Alarm> {
  const current = await findOrNotFound(prisma.alarm, id, 'Alarme');
  return prisma.alarm.update({ where: { id }, data: { ...(await parseAlarm(input, current)), lastFiredAt: new Date() } });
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
