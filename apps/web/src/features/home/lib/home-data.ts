import { addDays } from '@ordo/shared';
import * as fmt from '../../../lib/format';
import type { ViewRows } from '../../../components/data-table/table/table-engine';

/**
 * A day relative to today: « Aujourd’hui », « Demain », « Hier » or « lun. 9 nov. ».
 * @param {string} date YYYY-MM-DD.
 * @param {string} today Today.
 * @returns {string} Label.
 */
export function dayLabel(date: string, today: string): string {
  if (date === today) return 'Aujourd’hui';
  if (date === addDays(today, 1)) return 'Demain';
  if (date === addDays(today, -1)) return 'Hier';
  return fmt.weekday(date);
}

/** Name of the balance of the projection 30 days from today (`balanceIn30Days`). */
// eslint-disable-next-line no-restricted-syntax -- the name itself.
export const IN_30_DAYS = 'Dans 30 jours';

/**
 * Point of the treasury projection 30 days from today (the last one by then), shown on the home page.
 * @param {readonly T[]} series Projected balances, by day, from today.
 * @param {string} today Today.
 * @returns {T | undefined} Point, none without a projection by then.
 */
export function balanceIn30Days<T extends { date: string }>(series: readonly T[], today: string): T | undefined {
  const in30 = addDays(today, 30);
  return [...series].reverse().find((point) => point.date <= in30);
}

/**
 * Note of a card showing the default view of a page: its name, or that the page has none yet (the card then shows what
 * it shows without it).
 * @param {{ label: string } | null} view Default view of the page.
 * @param {string} page Name of the page.
 * @param {string} fallback What the card shows without view.
 * @returns {string} Note.
 */
export const viewNote = (view: { label: string } | null, page: string, fallback: string): string =>
  view ? `Vue « ${view.label} » de la page « ${page} ».` : `Aucune vue enregistrée sur la page « ${page} » : ${fallback}.`;

/** Row of a table shown in a home card, with its group. */
export interface ViewItem<T> {
  /** Key of the row in its group (a row of several groups is in each). */
  key: string;
  /** Key of its group ('' when not grouped). */
  group: string;
  row: T;
}

/**
 * Rows of a view of a table as the items of a home list, under the titles of their groups when the view groups them.
 * @param {ViewRows<T>} view Rows of the view (`useViewRows`).
 * @param {(row: T) => string} keyOf Key of a row.
 * @returns {{ items: ViewItem<T>[], group?: { key: Function, title: Function } }} Props of `HomeList` (its items and groups).
 */
export function viewList<T>({ groups, groupColumn }: ViewRows<T>, keyOf: (row: T) => string): { items: ViewItem<T>[]; group?: { key: (item: ViewItem<T>) => string; title: (key: string) => string } } {
  const labels = new Map(groups.map((group) => [group.key, group.label]));
  const items = groups.flatMap((group) => group.rows.map((row) => ({ key: `${group.key}/${keyOf(row)}`, group: group.key, row })));
  return { items, group: groupColumn ? { key: (item) => item.group, title: (key) => labels.get(key) ?? key } : undefined };
}
