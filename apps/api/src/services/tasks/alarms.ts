import { isDeepStrictEqual } from 'node:util';
import { type AlarmInput, alarmInputSchema, alarmRule, daySchema, formatOptionalDay, occurrenceDates, parseOptionalDay, ruleExceptions, splitRule, subtreeOf, type SplitRule, withoutExceptions } from '@ordo/shared';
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

/** Prisma data of an alarm (`parseAlarm`). */
type AlarmData = Awaited<ReturnType<typeof parseAlarm>>;

/**
 * Value of a column as it reads once stored, to compare data to write with a row: no value or `Prisma.DbNull` read as
 * null, a day by its instant, a JSON value without its keys left undefined (they are not stored).
 * @param {unknown} value Value.
 * @returns {unknown} Value as stored.
 */
const storedValue = (value: unknown): unknown =>
  value === undefined || value === null || value === Prisma.DbNull ? null : value instanceof Date ? value.getTime() : JSON.parse(JSON.stringify(value));

/**
 * Whether a row holds some data of an alarm as it is (`storedValue`), column by column.
 * @param {Partial<AlarmData>} data Data.
 * @param {Alarm} row Row.
 * @param {readonly (keyof AlarmData)[]} [keys] Columns compared. Optional. Default = those of the data.
 * @returns {boolean} Whether it does.
 */
const holds = (data: Partial<AlarmData>, row: Alarm, keys: readonly (keyof AlarmData)[] = Object.keys(data) as (keyof AlarmData)[]): boolean =>
  keys.every((key) => isDeepStrictEqual(storedValue(data[key]), storedValue(row[key as keyof Alarm])));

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
  const reprogrammed = !holds(data, current, PROGRAMMING);
  return prisma.alarm.update({ where: { id }, data: { ...data, ...(reprogrammed && { lastFiredAt: new Date() }) } });
}

/** Refusal of « Celle-ci et les suivantes » on an alarm that does not repeat. */
export const NOT_REPEATED_ALARM = 'Cette alarme ne se répète pas.';

/**
 * Rule of a repeated alarm split at one of its occurrences (`splitRule`): its first day, and the two rules (none on its
 * first occurrence). Refused for an alarm that does not repeat (`NOT_REPEATED_ALARM`) or a day that is not one of its
 * occurrences (« Occurrence introuvable. »).
 * @param {Pick<Alarm, 'type' | 'startDate' | 'time' | 'recurrence' | 'exceptions'>} alarm Alarm.
 * @param {string} day Occurrence (the day of its rule).
 * @returns {{ start: string, split: SplitRule | null }} First day and split.
 */
function alarmSplitAt(alarm: Pick<Alarm, 'type' | 'startDate' | 'time' | 'recurrence' | 'exceptions'>, day: string): { start: string; split: SplitRule | null } {
  const start = formatOptionalDay(alarm.startDate);
  const rule = alarm.type === 'TRACKING_DURATION' ? null : alarmRule({ ...alarm, startDate: start });
  if (!rule || !start) throw clientError('BAD_USER_INPUT', NOT_REPEATED_ALARM);
  if (!occurrenceDates(rule, start, day, day).includes(day)) throw clientError('BAD_USER_INPUT', 'Occurrence introuvable.');
  return { start, split: splitRule(rule, start, day) };
}

/**
 * Inputs of the two alarms of a split: the alarm ending before the occurrence, and the new one from it with the same
 * settings.
 * @param {Alarm} alarm Alarm split, as stored.
 * @param {SplitRule} split Its rule split.
 * @returns {{ before: Partial<AlarmInput>, after: AlarmInput }} The change of the alarm, and the new alarm.
 */
function splitInputs(alarm: Alarm, split: SplitRule): { before: Partial<AlarmInput>; after: AlarmInput } {
  const { rule: after } = split.after;
  return {
    before: { recurrence: withoutExceptions(split.before), exceptions: [...ruleExceptions(split.before)] },
    after: { ...storedAlarmInput(alarm), startDate: split.after.start as AlarmInput['startDate'], recurrence: withoutExceptions(after), exceptions: [...ruleExceptions(after)] },
  };
}

/**
 * Locks alarms of the workspace (`FOR UPDATE`) for the transaction under way: a second split or undo of them at once
 * waits for it.
 * @param {string[]} ids Alarms.
 * @returns {Promise<void>}
 */
async function lockAlarms(ids: string[]): Promise<void> {
  await prisma.$queryRaw`SELECT "id" FROM "Alarm" WHERE "id" = ANY(${ids}) AND "workspaceId" = ${currentWorkspaceId()} ORDER BY "id" FOR UPDATE`;
}

/**
 * « Celle-ci et les suivantes » from an occurrence of a repeated alarm, in one transaction (`splitRule`): the alarm stops
 * before it (its repetition ends the day before, or its count is reduced to the occurrences before; its exceptions
 * before that day stay, its programming starts afresh as for any change: `patchAlarm`), and a new alarm with the same
 * settings (label, note, type, time, project, task, on or off; its project and task kept even archived, as the alarm
 * keeps them) starts on it, with the rest of its repetition and its exceptions from that day. The alarm is locked
 * (`FOR UPDATE`, in its workspace) for the transaction: a second split at once waits, then finds the occurrence gone.
 * On its first occurrence, « Celle-ci et les suivantes » is « Toutes »: the alarm is
 * returned unchanged. Refused for an alarm that does not repeat (`NOT_REPEATED_ALARM`) or a day that is not one of its
 * occurrences (« Occurrence introuvable. »). Undone by `undoAlarmSplit`.
 * @param {string} id Alarm id.
 * @param {string} date Occurrence (the day of its rule).
 * @returns {Promise<Alarm>} New alarm (the alarm itself on its first occurrence).
 */
export async function splitAlarm(id: string, date: string): Promise<Alarm> {
  const day = parseInput(daySchema(), date);
  return inTransaction(async () => {
    // One split of an alarm at a time: a second one (a double click) waits, then finds the occurrence gone.
    await lockAlarms([id]);
    const current = await findOrNotFound(prisma.alarm, id, 'Alarme');
    const { split } = alarmSplitAt(current, day);
    if (!split) return current;
    const { before, after } = splitInputs(current, split);
    await patchAlarm(id, before);
    // Its project and task kept as the alarm has them, archived ones too (checked against the alarm, as a change).
    return prisma.alarm.create({ data: await parseAlarm(after, current) });
  });
}

/** Refusal of the undo of a split once the alarm or the new one changed. */
export const ALARM_SPLIT_CHANGED = 'L’alarme ou sa suite a changé depuis : la coupure ne peut plus être annulée.';

/**
 * Undo of « Celle-ci et les suivantes » (`splitAlarm`), in one transaction, both alarms locked (`FOR UPDATE`, in their
 * workspace): the alarm gets back the repetition and exceptions it had (as the page had them before the split), and the
 * new alarm is deleted. The split is made again from them: refused (`ALARM_SPLIT_CHANGED`) unless the alarm and the new
 * one are still exactly what it gives (neither changed since, the new one with the settings of the alarm); a rung
 * occurrence changes nothing of it. Its programming goes on from the last occurrence either one rang (`lastFiredAt`;
 * the new one never rung: its creation, when the split started the alarm afresh): none rings twice, none after is
 * missed. Refused when either alarm no longer exists (« Alarme introuvable. »).
 * @param {string} id Alarm split.
 * @param {string} splitId New alarm the split created.
 * @param {string} date Occurrence it was split at (the day of its rule).
 * @param {Pick<AlarmInput, 'recurrence' | 'exceptions'>} previous Repetition and exceptions of the alarm before the split.
 * @returns {Promise<Alarm>} The alarm, as before the split.
 */
export async function undoAlarmSplit(id: string, splitId: string, date: string, previous: Pick<AlarmInput, 'recurrence' | 'exceptions'>): Promise<Alarm> {
  const day = parseInput(daySchema(), date);
  if (id === splitId) throw clientError('BAD_USER_INPUT', ALARM_SPLIT_CHANGED);
  return inTransaction(async () => {
    await lockAlarms([id, splitId]);
    const current = await findOrNotFound(prisma.alarm, id, 'Alarme');
    const next = await findOrNotFound(prisma.alarm, splitId, 'Alarme');
    const restored = await parseAlarm({ ...storedAlarmInput(current), recurrence: previous.recurrence, exceptions: previous.exceptions ?? [] }, current);
    // Sent without repetition, or the alarm on a duration since: not a repetition a split came from.
    if (storedValue(restored.recurrence) === null || current.type === 'TRACKING_DURATION') throw clientError('BAD_USER_INPUT', ALARM_SPLIT_CHANGED);
    const { split } = alarmSplitAt({ ...current, recurrence: storedValue(restored.recurrence) as Alarm['recurrence'], exceptions: storedValue(restored.exceptions) as Alarm['exceptions'] }, day);
    if (!split) throw clientError('BAD_USER_INPUT', ALARM_SPLIT_CHANGED);
    const { before, after } = splitInputs(current, split);
    const ended = await parseAlarm({ ...storedAlarmInput(current), ...before } as AlarmInput, current);
    if (!holds(ended, current) || !holds(await parseAlarm(after, current), next)) throw clientError('BAD_USER_INPUT', ALARM_SPLIT_CHANGED);
    // The last occurrence rung by either one (the split started both afresh: the new one from its creation).
    const rung = Math.max(current.lastFiredAt?.getTime() ?? 0, (next.lastFiredAt ?? next.createdAt).getTime());
    await prisma.alarm.delete({ where: { id: splitId } });
    return prisma.alarm.update({ where: { id }, data: { ...restored, lastFiredAt: new Date(rung) } });
  });
}

/**
 * Records that an alarm rang, so it does not ring again for the same occurrence: its `lastFiredAt` only ever moves
 * forward, in one write (two rings recorded at once keep the later one). An alarm deleted meanwhile: nothing to record.
 * Refused for a moment more than a minute ahead (« Moment invalide. »).
 * @param {string} id Alarm id.
 * @param {Date} at Moment of the occurrence.
 * @returns {Promise<void>}
 */
export async function markAlarmFired(id: string, at: Date): Promise<void> {
  if (at.getTime() > Date.now() + 60_000) throw clientError('BAD_USER_INPUT', 'Moment invalide.');
  await prisma.alarm.updateMany({ where: { id, OR: [{ lastFiredAt: null }, { lastFiredAt: { lt: at } }] }, data: { lastFiredAt: at } });
}

/**
 * Takes its alarms off a task about to go (a task made a routine): they stay, without it, as they stay without their
 * project.
 * @param {string} taskId Task.
 * @returns {Promise<void>}
 */
export async function releaseTaskAlarms(taskId: string): Promise<void> {
  await prisma.alarm.updateMany({ where: { taskId }, data: { taskId: null } });
}

/**
 * Deletes an alarm.
 * @param {string} id Alarm id.
 * @returns {Promise<void>}
 */
export async function deleteAlarm(id: string): Promise<void> {
  await deleteOrNotFound(prisma.alarm.deleteMany({ where: { id } }), 'Alarme');
}
