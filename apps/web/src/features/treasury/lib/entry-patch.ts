import { mappedExceptions, ruleApart, ruleExceptions, type Recurrence, type TreasuryEntryInput } from '@ordo/shared';
import type { EntryValues } from './entry-values';
import { signedAmount } from './direction';

/**
 * Whether a rule has an occurrence « modifiée » with another amount.
 * @param {Recurrence | null} rule Rule of a forecast, with its exceptions.
 * @returns {boolean} One has an amount.
 */
const hasExceptionAmounts = (rule: Recurrence | null): rule is Recurrence => Boolean(rule && ruleExceptions(rule).some((exception) => typeof exception.amount === 'number'));

/**
 * Other amounts of the occurrences « modifiées » of a forecast signed by its direction, as its amount is: they always
 * follow it (its direction changed, they turn round with it).
 * @param {Recurrence | null} rule Rule of the forecast, with its exceptions.
 * @param {EntryValues['direction']} direction Direction of the forecast.
 * @returns {Recurrence | null} Rule; null: none. The same one when no exception has an amount.
 */
export function exceptionsSignedBy(rule: Recurrence | null, direction: EntryValues['direction']): Recurrence | null {
  if (!hasExceptionAmounts(rule)) return rule;
  return mappedExceptions(rule, (exception) => (typeof exception.amount === 'number' ? { ...exception, amount: signedAmount(exception.amount, direction) } : exception));
}

/**
 * Input of an entry saved from its values: the amount signed by its direction, no repetition for an actual entry (a
 * forecast's: its rhythm and its exceptions apart, `ruleApart`, their other amounts signed by its direction too:
 * `exceptionsSignedBy`), no settlement for a forecast.
 * @param {EntryValues} input Values.
 * @returns {object} Input of the save.
 */
export function entryPayload(input: EntryValues) {
  const { direction, ...fields } = input;
  return {
    ...fields,
    amount: direction === 'IN' ? input.amount : -input.amount,
    ...(input.status === 'FORECAST' && input.recurrence ? ruleApart(exceptionsSignedBy(input.recurrence, direction) as Recurrence) : { recurrence: null, exceptions: [] }),
    allocations: input.status === 'ACTUAL' ? input.allocations : [],
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    lines: input.lines.map(({ links: _links, ...line }) => ({ ...line, value: line.mode === 'AMOUNT' && direction === 'OUT' ? -line.value : line.value })),
  };
}

/**
 * Fields of the input of an entry a change of a field of its values sends: its direction signs its amount and the
 * amounts of its lines; its status, which repetition and which documents settled it keeps; its repetition, its
 * rule and its exceptions apart. The others are fields of the input of the same name.
 */
const PAYLOAD_FIELDS: Partial<Record<keyof EntryValues, readonly string[]>> = {
  direction: ['amount', 'lines'],
  status: ['status', 'recurrence', 'exceptions', 'allocations'],
  recurrence: ['recurrence', 'exceptions'],
};

/**
 * Patch of an entry from fields of its values changed: the fields of its input they give only (`entryPayload` of the
 * values once changed), never the whole entry; its lines (its split, one field) only when they change, or when its
 * direction signs them again: all of them turn round with it (their values relative to it kept: −100 € = −120 € +
 * 20 € becomes +100 € = +120 € − 20 €); a forecast whose direction changes sends its exceptions too when one has
 * another amount, signed again with it (`exceptionsSignedBy`), wherever the direction changes (form, cell, bulk edit).
 * @param {Partial<EntryValues>} changes Fields changed.
 * @param {EntryValues} previous Values of the entry before the change (its direction and amount sign the amounts).
 * @returns {Partial<TreasuryEntryInput>} Patch.
 */
export function entryPatch(changes: Partial<EntryValues>, previous: EntryValues): Partial<TreasuryEntryInput> {
  const values = { ...previous, ...changes };
  const payload: Record<string, unknown> = entryPayload(values);
  const fields = new Set<string>(Object.keys(changes).flatMap((field) => PAYLOAD_FIELDS[field as keyof EntryValues] ?? [field]));
  // Its direction changed: the other amounts of its occurrences « modifiées » turn round with it.
  if (changes.direction !== undefined && changes.direction !== previous.direction && values.status === 'FORECAST' && hasExceptionAmounts(values.recurrence)) {
    fields.add('recurrence');
    fields.add('exceptions');
  }
  // Not split: changing its direction leaves its lines alone.
  if (!values.lines.length && changes.lines === undefined) fields.delete('lines');
  return Object.fromEntries([...fields].filter((field) => field in payload).map((field) => [field, payload[field]])) as Partial<TreasuryEntryInput>;
}

/**
 * Change of the direction of an entry in its form: no document settled any more (which ones can be depends on it), its
 * payment method kept only when it goes that way too; its lines all turn round with it (their values, relative to it,
 * kept, signed again when saved: `entryPayload`), the other amounts of its occurrences « modifiées » too
 * (`entryPatch`, `exceptionsSignedBy`).
 * @param {EntryValues['direction']} direction New direction.
 * @param {{ id: string, incoming: boolean, outgoing: boolean } | undefined} method Its payment method, if any.
 * @returns {Partial<EntryValues>} Change.
 */
export function directionChange(
  direction: EntryValues['direction'],
  method: { id: string; incoming: boolean; outgoing: boolean } | undefined,
): Partial<EntryValues> {
  return {
    direction,
    allocations: [],
    methodId: method && (direction === 'IN' ? method.incoming : method.outgoing) ? method.id : null,
  };
}
