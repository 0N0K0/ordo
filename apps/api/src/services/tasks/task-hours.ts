import { newScheduleLimitBreak, noTaskHours, readTaskHours, storedTaskHours, taskHoursSchema, type TaskHours } from '@ordo/shared';
import { clientError, fieldError, parseInput } from '../../graphql/errors';
import { toJson } from '../core/json';
import { assertRhythmsOnly, RULE_WITH_EXCEPTIONS_REFUSAL } from '../core/repetition';

/**
 * Refuses « Horaires » sent as a list of cases (a page opened before their exceptions were kept next to them, in the
 * rules of their cases), rather than saving them without (`RULE_WITH_EXCEPTIONS_REFUSAL`).
 * @param {unknown} hours « Horaires » sent, before their validation.
 * @returns {void}
 */
export function assertHoursApart(hours: unknown): void {
  if (Array.isArray(hours)) throw clientError('BAD_USER_INPUT', RULE_WITH_EXCEPTIONS_REFUSAL);
}

/**
 * « Horaires » of a task as Prisma stores them, from those sent (validated: `taskHoursSchema`): their rules of their
 * rhythm alone (one with exceptions in it is refused: `RULE_WITH_EXCEPTIONS_REFUSAL`), within the limits of their
 * durations (one saved before that breaks them stays), the days of their hours kept to those their rule offers and
 * their exceptions kept as those of a créneau (`storedTaskHours`); null: none (any time); undefined: unchanged. A sub-task that inherits them (`HOURS`) keeps
 * only its own exceptions (they add to its parent's), its cases those of its parent.
 * @param {TaskHours | null | undefined} hours « Horaires » sent.
 * @param {unknown} current « Horaires » stored (JSON), none for a new task.
 * @param {boolean} [inherited] It inherits them. Optional. Default = false.
 * @returns {ReturnType<typeof toJson> | undefined} Data.
 */
export function taskHoursData(hours: TaskHours | null | undefined, current: unknown, inherited = false): ReturnType<typeof toJson> | undefined {
  if (hours === undefined) return undefined;
  if (!hours) return toJson(noTaskHours());
  if (inherited) return toJson({ cases: [], exceptions: hours.exceptions });
  assertRhythmsOnly(hours.cases.map((item) => item.rule));
  // Checked again once the days of their hours are kept to those their rule offers (hours that come to overlap).
  const stored = parseInput(taskHoursSchema, storedTaskHours(hours));
  const broken = newScheduleLimitBreak(stored.cases, readTaskHours(current).cases);
  if (broken) throw fieldError('hours', broken.message);
  return toJson(stored);
}
