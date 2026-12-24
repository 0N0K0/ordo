import { linkedEntryTotals, round2, toCents } from '@ordo/shared';
import { inOutTotals, type InOutTotals } from '../../../components/money/money-totals';
import type { ForecastEntry } from '../api';
import type { ForecastRow } from './treasury-columns';

/**
 * Whether a row of the forecast counts with the links of its entry: a forecast or a coming entry shown once among the
 * rows counted (a link cannot tell which occurrence of a repeated one it offsets), whole: not split, or split with all
 * its parts still expected (its amount, that of its entry; an occurrence with parts realized, or changed, expects other
 * parts than the lines of its entry).
 * @param {ForecastRow} row Row.
 * @param {ForecastEntry | undefined} entry Its entry.
 * @param {number} times Rows of its entry counted.
 * @returns {boolean} Counted with its links.
 */
function linkable(row: ForecastRow, entry: ForecastEntry | undefined, times: number): entry is ForecastEntry {
  if (!entry || times !== 1) return false;
  return entry.lines.length === 0 || toCents(row.item.amount) === toCents(entry.amount);
}

/**
 * Money in and out of rows of the forecast, linked money in and out offset as in the entries (`linkedEntryTotals`): a
 * forecast or a coming entry with its links and its split, at the amount and the day of its row (`linkable`); the other
 * rows by their parts still expected, as the projection gives them (each line of a split one in its own direction,
 * what they leave; a document whole), without offset: an invoice or a credit note due, an imported one, a recurring
 * invoice to come, an occurrence of a repeated forecast counted several times or with parts realized. A draft counts
 * nowhere: its rows are left out.
 * @param {readonly ForecastRow[]} rows Rows counted.
 * @param {(row: ForecastRow) => ForecastEntry | undefined} entryOf Entry of a row.
 * @returns {InOutTotals} Money in and out once offset (both positive, €).
 */
export function forecastTotals(rows: readonly ForecastRow[], entryOf: (row: ForecastRow) => ForecastEntry | undefined): InOutTotals {
  const counted = rows.filter((row) => !row.item.draft);
  const shown = new Map<string, number>();
  for (const row of counted) {
    const id = entryOf(row)?.id;
    if (id) shown.set(id, (shown.get(id) ?? 0) + 1);
  }
  const linked: ForecastEntry[] = [];
  const plain: number[] = [];
  for (const row of counted) {
    const entry = entryOf(row);
    if (linkable(row, entry, entry ? (shown.get(entry.id) ?? 0) : 0)) linked.push({ ...entry, date: row.item.date, amount: row.item.amount });
    else plain.push(...(row.item.parts.length ? row.item.parts.map((part) => part.amount) : [row.item.amount]));
  }
  const offset = linkedEntryTotals(linked);
  const rest = inOutTotals(plain);
  return { incoming: round2(offset.incoming + rest.incoming), outgoing: round2(offset.outgoing + rest.outgoing) };
}
