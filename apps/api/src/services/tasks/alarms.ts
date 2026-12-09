import { isDeepStrictEqual } from 'node:util';
import { type AlarmInput, alarmInputSchema, alarmRule, daySchema, formatOptionalDay, occurrenceDates, parseOptionalDay, ruleExceptions, splitRule, subtreeOf, withoutExceptions } from '@ordo/shared';
import { inTransaction, prisma } from '../../db';
import { currentWorkspaceId } from '../../workspace-context';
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

/**
 * An alarm as stored, as an input (its exceptions apart: kept unless given).
 * @param {Alarm} alarm Alarm.
 * @returns {AlarmInput} Input.
 */
const storedAlarmInput = (alarm: Alarm): AlarmInput => ({
  label: alarm.label,
  note: alarm.note,
  type: alarm.type,
  startDate: formatOptionalDay(alarm.startDate) as AlarmInput['startDate'],
  time: alarm.time,
  recurrence: alarm.recurrence as AlarmInput['recurrence'],
  minutes: alarm.minutes,
  projectId: alarm.projectId,
  taskId: alarm.taskId,
  enabled: alarm.enabled,
});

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
  const stored = storedAlarmInput(current);
  const given = Object.fromEntries(Object.entries(changes).filter(([, value]) => value !== undefined));
  const data = await parseAlarm({ ...stored, ...given } as AlarmInput, current);
  // Its programming changed (type, day, time, repetition, exceptions, minutes, turned on or off): it starts afresh, the
  // occurrences already past do not ring; its label, description, project or task change nothing of it.
  const reprogrammed = PROGRAMMING.some((key) => !isDeepStrictEqual(data[key] === Prisma.DbNull ? null : (data[key] ?? null), current[key] ?? null));
  return prisma.alarm.update({ where: { id }, data: { ...data, ...(reprogrammed && { lastFiredAt: new Date() }) } });
}

/** Refusal of « Celle-ci et les suivantes » on an alarm that does not repeat. */
export const NOT_REPEATED_ALARM = 'Cette alarme ne se répète pas.';

/**
 * « Celle-ci et les suivantes » from an occurrence of a repeated alarm, in one transaction (`splitRule`): the alarm stops
 * before it (its repetition ends the day before, or its count is reduced to the occurrences before; its exceptions
 * before that day stay, its programming starts afresh as for any change: `patchAlarm`), and a new alarm with the same
 * settings (label, note, type, time, project, task, on or off; its project and task kept even archived, as the alarm
 * keeps them) starts on it, with the rest of its repetition and its exceptions from that day. The alarm is locked
 * (`FOR UPDATE`, in its workspace) for the transaction: a second split at once waits, then finds the occurrence gone.
 * On its first occurrence, « Celle-ci et les suivantes » is « Toutes »: the alarm is
 * returned unchanged. Refused for an alarm that does not repeat (`NOT_REPEATED_ALARM`) or a day that is not one of its
 * occurrences (« Occurrence introuvable. »).
 * @param {string} id Alarm id.
 * @param {string} date Occurrence (the day of its rule).
 * @returns {Promise<Alarm>} New alarm (the alarm itself on its first occurrence).
 */
export async function splitAlarm(id: string, date: string): Promise<Alarm> {
  const day = parseInput(daySchema(), date);
  return inTransaction(async () => {
    // One split of an alarm at a time: a second one (a double click) waits, then finds the occurrence gone.
    await prisma.$queryRaw`SELECT "id" FROM "Alarm" WHERE "id" = ${id} AND "workspaceId" = ${currentWorkspaceId()} FOR UPDATE`;
    const current = await findOrNotFound(prisma.alarm, id, 'Alarme');
    const start = formatOptionalDay(current.startDate);
    const rule = current.type === 'TRACKING_DURATION' ? null : alarmRule({ ...current, startDate: start });
    if (!rule || !start) throw clientError('BAD_USER_INPUT', NOT_REPEATED_ALARM);
    if (!occurrenceDates(rule, start, day, day).includes(day)) throw clientError('BAD_USER_INPUT', 'Occurrence introuvable.');
    const split = splitRule(rule, start, day);
    if (!split) return current;
    await patchAlarm(id, { recurrence: withoutExceptions(split.before), exceptions: [...ruleExceptions(split.before)] });
    const { rule: after } = split.after;
    const input: AlarmInput = { ...storedAlarmInput(current), startDate: split.after.start as AlarmInput['startDate'], recurrence: withoutExceptions(after), exceptions: [...ruleExceptions(after)] };
    // Its project and task kept as the alarm has them, archived ones too (checked against the alarm, as a change).
    return prisma.alarm.create({ data: await parseAlarm(input, current) });
  });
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
