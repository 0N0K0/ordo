import { followingScopeOffered, ruleCutBefore, type Recurrence } from '@ordo/shared';
import * as fmt from '../../lib/format';
import { askScope } from './ask-scope';
import { withSkipped } from './exceptions';

/** An occurrence of an item repeated by a single rule whose exceptions are kept with it (an alarm, a forecast, a recurring invoice). */
export interface RuleOccurrenceDeletion {
  /** Rule of the item, with its exceptions. */
  rule: Recurrence;
  /** First date of the rule. */
  start: string;
  /** Day of the rule of the occurrence. */
  date: string;
  /** Title of the question (« Supprimer une prévision répétée »). */
  title: string;
  /** Name of the item, in the toast of « Celle-ci et les suivantes ». */
  label: string;
  /** Saves the item with another rule, then tells it (`done`). */
  save: (rule: Recurrence, done: string) => void;
  /** Deletes the item itself, with its usual confirmation. */
  removeAll: () => void;
}

/**
 * « Supprimer » from an occurrence of an item repeated by a single rule, the same question everywhere (`askScope`):
 * « Cette occurrence » (a « supprimée » exception of its rule: « Occurrence du … supprimée. »), « Celle-ci et les
 * suivantes » (its rule ends before it, the previous ones untouched, an earlier one moved to it or after going too:
 * `ruleCutBefore`; « « … » s’arrête avant le …. »; offered neither on its first nor on its last one), or « Toutes les
 * occurrences » (the item itself, `removeAll`, as when nothing is left before it).
 * @param {RuleOccurrenceDeletion} occurrence Occurrence, its item and how to save or delete it.
 * @returns {Promise<void>} Done (nothing when the question is closed).
 */
export async function askOccurrenceDeletion({ rule, start, date, title, label, save, removeAll }: RuleOccurrenceDeletion): Promise<void> {
  const scope = await askScope({ action: 'delete', title, allowFollowing: followingScopeOffered(rule, start, date) });
  if (!scope) return;
  const day = fmt.dayLong(date);
  if (scope === 'THIS') return save(withSkipped(rule, date), `Occurrence du ${day} supprimée.`);
  const cut = scope === 'FOLLOWING' ? ruleCutBefore(rule, start, date) : null;
  if (!cut) return removeAll();
  save(cut, `« ${label} » s’arrête avant le ${day}.`);
}
