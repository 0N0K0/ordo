import { repetitionApart, ruleExceptions, storedExceptions, type Recurrence, type RuleException } from '@ordo/shared';
import { Prisma } from '../../generated/prisma/client';
import { clientError } from '../../graphql/errors';
import { toJson } from './json';

/** Refusal of a rule sent with exceptions in it, by a page opened before they were kept apart. */
export const RULE_WITH_EXCEPTIONS_REFUSAL = 'Cette page date d’avant une mise à jour : rechargez-la pour enregistrer la répétition.';

/**
 * Refuses rules sent with exceptions in them (a page opened before they were kept apart), rather than saving them
 * without (`RULE_WITH_EXCEPTIONS_REFUSAL`).
 * @param {readonly (Recurrence | null | undefined)[]} rules Rules sent.
 * @returns {void}
 */
export function assertRhythmsOnly(rules: readonly (Recurrence | null | undefined)[]): void {
  if (rules.some((rule) => ruleExceptions(rule).length)) throw clientError('BAD_USER_INPUT', RULE_WITH_EXCEPTIONS_REFUSAL);
}

/** A repetition as Prisma stores it: the rule's rhythm alone, and the exceptions apart. */
interface RepetitionData<R> {
  recurrence: R;
  exceptions: Prisma.InputJsonValue;
}

export function repetitionData(rule: Recurrence, exceptions: readonly RuleException[] | undefined, stored: unknown, start: string): RepetitionData<Prisma.InputJsonValue>;
export function repetitionData(
  rule: Recurrence | null | undefined,
  exceptions: readonly RuleException[] | undefined,
  stored: unknown,
  start: string | null,
): RepetitionData<Prisma.InputJsonValue | typeof Prisma.DbNull>;
/**
 * Repetition of an item that keeps its exceptions apart (an alarm, a forecast, a recurring invoice), as Prisma stores
 * it: its rule's rhythm alone in `recurrence`, its exceptions in `exceptions`, those still days of the rule from its
 * first day (`repetitionApart`). The exceptions sent replace those stored; none sent, those stored are kept. No rule:
 * none, and no exceptions. A rule sent with exceptions in it (a page opened before they were kept apart) is refused
 * (`RULE_WITH_EXCEPTIONS_REFUSAL`), never saved without them.
 * @param {Recurrence | null | undefined} rule Rule (its rhythm; anything of an exception in it is left out).
 * @param {readonly RuleException[] | undefined} exceptions Exceptions sent (none: those stored are kept).
 * @param {unknown} stored Exceptions stored (JSON), kept when none are sent (null: the caller resolved them already).
 * @param {string | null} start First day of the rule.
 * @returns {RepetitionData<Prisma.InputJsonValue | typeof Prisma.DbNull>} Data.
 */
export function repetitionData(
  rule: Recurrence | null | undefined,
  exceptions: readonly RuleException[] | undefined,
  stored: unknown,
  start: string | null,
): RepetitionData<Prisma.InputJsonValue | typeof Prisma.DbNull> {
  if (!rule || !start) return { recurrence: Prisma.DbNull, exceptions: [] };
  // A page opened before the exceptions were kept apart sends them in the rule: refused rather than lost.
  assertRhythmsOnly([rule]);
  const apart = repetitionApart(rule, exceptions ?? storedExceptions(stored), start);
  return { recurrence: toJson(apart.recurrence), exceptions: toJson(apart.exceptions) };
}
