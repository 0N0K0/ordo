import { mappedExceptions, ruleApart, ruleExceptions, sumOf, type Recurrence, type TreasuryAllocationInput, type TreasuryEntryInput, type TreasuryEntryLineInput } from '@ordo/shared';
import type { EntryValues } from './entry-values';
import { signedAmount } from './direction';
import type { LineValues } from './lines';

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
    lines: input.lines.map((line) => linePayload(line, direction)),
  };
}

/**
 * Input of a line saved from its values: its value signed by the direction of its entry (an amount; a percentage is
 * of the amount, already signed), its links as shown left out.
 * @param {LineValues} line Line.
 * @param {EntryValues['direction']} direction Direction of its entry.
 * @returns {object} Input of the save.
 */
export function linePayload(line: LineValues, direction: EntryValues['direction']) {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { links: _links, ...fields } = line;
  return { ...fields, value: line.mode === 'AMOUNT' && direction === 'OUT' ? -line.value : line.value };
}

/**
 * Patch of a line from fields of its values changed: those fields only (`linePayload` of the line once changed),
 * never the whole line nor its id; its value whenever its unit changes too (its sign follows its unit); its links as
 * shown never sent.
 * @param {Partial<LineValues>} changes Fields changed.
 * @param {LineValues} previous The line before the change.
 * @param {EntryValues['direction']} direction Direction of its entry.
 * @returns {Partial<TreasuryEntryLineInput>} Patch.
 */
export function linePatch(changes: Partial<LineValues>, previous: LineValues, direction: EntryValues['direction']): Partial<TreasuryEntryLineInput> {
  const payload: Record<string, unknown> = linePayload({ ...previous, ...changes }, direction);
  const fields = new Set(Object.keys(changes).filter((field) => field !== 'id' && field !== 'links' && changes[field as keyof LineValues] !== undefined));
  if (fields.has('mode')) fields.add('value');
  return Object.fromEntries([...fields].map((field) => [field, payload[field]])) as Partial<TreasuryEntryLineInput>;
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

/** Lists of a line sent as what is added and removed (`lineListChanges`). */
const LINE_LISTS = ['linkedLineIds', 'linkedEntryIds', 'libraryDocumentIds', 'projectResourceIds'] as const;

/** Ids added to some lists of a line and removed from them (`updateTreasuryEntryLine`'s `lists`). */
export type LineListChanges = Partial<Record<(typeof LINE_LISTS)[number], { added: string[]; removed: string[] }>>;

/**
 * A change of a line with its links and supporting documents told as what is added and removed, compared with the
 * line as shown: applied to the line as stored when it is saved, a change made before the answer of another one never
 * undoes it (a link, a document added just before kept). Its other fields, and its links as shown, left as they are.
 * @param {Partial<LineValues>} changes Fields changed.
 * @param {LineValues} shown The line as shown before the change.
 * @returns {{ changes: Partial<LineValues>, lists: LineListChanges }} Other fields changed, and the lists changed.
 */
export function lineListChanges(changes: Partial<LineValues>, shown: LineValues): { changes: Partial<LineValues>; lists: LineListChanges } {
  const lists: LineListChanges = {};
  const others: Partial<LineValues> = { ...changes };
  for (const field of LINE_LISTS) {
    const next = changes[field];
    delete others[field];
    if (next === undefined) continue;
    const before = new Set(shown[field]);
    const after = new Set(next);
    const added = [...after].filter((id) => !before.has(id));
    const removed = [...before].filter((id) => !after.has(id));
    if (added.length || removed.length) lists[field] = { added, removed };
  }
  return { changes: others, lists };
}

/**
 * What the documents an entry settles give to an empty entry, saved with them: its amount (the sum they settle) when
 * it has none, its label (« Règlement … », « Remboursement … » and the name of the first one) when it has none.
 * @param {Pick<EntryValues, 'amount' | 'label' | 'allocations'>} values Values of the entry.
 * @param {(allocation: TreasuryAllocationInput) => string | undefined} nameOf Name of a document settled (none: not chosen).
 * @param {boolean} incoming Money in (an invoice settled), else out (a credit note refunded).
 * @returns {Partial<EntryValues>} Amount and label given; none for an entry that has them.
 */
export function settledDocumentFill(
  values: Pick<EntryValues, 'amount' | 'label' | 'allocations'>,
  nameOf: (allocation: TreasuryAllocationInput) => string | undefined,
  incoming: boolean,
): Partial<EntryValues> {
  const total = sumOf(values.allocations, (allocation) => allocation.amount);
  const name = values.allocations.map(nameOf).find(Boolean);
  return {
    ...(!values.amount && total > 0 && { amount: total }),
    ...(!values.label.trim() && name && { label: `${incoming ? 'Règlement' : 'Remboursement'} ${name}` }),
  };
}
