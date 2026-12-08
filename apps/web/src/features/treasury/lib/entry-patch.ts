import { ruleApart, type TreasuryEntryInput } from '@ordo/shared';
import type { EntryValues } from './entry-values';
import { linesForNewDirection } from './lines';

/**
 * Input of an entry saved from its values: the amount signed by its direction, no repetition for an actual entry (a
 * forecast's: its rhythm and its exceptions apart, `ruleApart`), no settlement for a forecast.
 * @param {EntryValues} input Values.
 * @returns {object} Input of the save.
 */
export function entryPayload(input: EntryValues) {
  const { direction, ...fields } = input;
  return {
    ...fields,
    amount: direction === 'IN' ? input.amount : -input.amount,
    ...(input.status === 'FORECAST' && input.recurrence ? ruleApart(input.recurrence) : { recurrence: null, exceptions: [] }),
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
 * direction signs them again: those of its former direction follow it, those it had the other way keep theirs.
 * @param {Partial<EntryValues>} changes Fields changed.
 * @param {EntryValues} previous Values of the entry before the change (its direction and amount sign the amounts).
 * @returns {Partial<TreasuryEntryInput>} Patch.
 */
export function entryPatch(changes: Partial<EntryValues>, previous: EntryValues): Partial<TreasuryEntryInput> {
  // Its direction changed (its lines not given): its lines the other way keep their direction (`linesForNewDirection`).
  const turned = changes.direction !== undefined && changes.direction !== previous.direction && changes.lines === undefined;
  const values = { ...previous, ...changes, ...(turned && { lines: linesForNewDirection(previous.lines) }) };
  const payload: Record<string, unknown> = entryPayload(values);
  const fields = new Set<string>(Object.keys(changes).flatMap((field) => PAYLOAD_FIELDS[field as keyof EntryValues] ?? [field]));
  // Not split: changing its direction leaves its lines alone.
  if (!values.lines.length && changes.lines === undefined) fields.delete('lines');
  return Object.fromEntries([...fields].filter((field) => field in payload).map((field) => [field, payload[field]])) as Partial<TreasuryEntryInput>;
}

/**
 * Change of the direction of an entry in its form: no document settled any more (which ones can be depends on it), its
 * payment method kept only when it goes that way too; the lines of a new entry (a compensation in mirror) the other
 * way keep their direction (`linesForNewDirection`; those of an entry saved: by `entryPatch`).
 * @param {EntryValues} values Values before the change.
 * @param {EntryValues['direction']} direction New direction.
 * @param {{ id: string, incoming: boolean, outgoing: boolean } | undefined} method Its payment method, if any.
 * @param {boolean} isNew A new entry (not saved yet).
 * @returns {Partial<EntryValues>} Change.
 */
export function directionChange(
  values: EntryValues,
  direction: EntryValues['direction'],
  method: { id: string; incoming: boolean; outgoing: boolean } | undefined,
  isNew: boolean,
): Partial<EntryValues> {
  return {
    direction,
    allocations: [],
    methodId: method && (direction === 'IN' ? method.incoming : method.outgoing) ? method.id : null,
    ...(isNew && direction !== values.direction && values.lines.length > 0 && { lines: linesForNewDirection(values.lines) }),
  };
}
