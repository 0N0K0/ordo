import { shoppingCost, sumOf } from '@ordo/shared';
import type { PdfTable, PdfTableRow } from '../../../lib/pdf-table';
import type { ShoppingItem, ShoppingList } from '../api';
import type { ShoppingRow } from './shopping-format';
import * as fmt from '../../../lib/format';

/**
 * Names of the people an item is for.
 * @param {ShoppingItem} item Item.
 * @param {{ members: Map<string, string>, relations: Map<string, string> }} people Names by id.
 * @returns {string} Names, comma separated.
 */
const peopleText = (item: ShoppingItem, people: { members: Map<string, string>; relations: Map<string, string> }) =>
  [...item.memberIds.map((id) => people.members.get(id)), ...item.relationIds.map((id) => people.relations.get(id))].filter(Boolean).join(', ');

/**
 * Estimated total of items (those without price left out).
 * @param {ShoppingItem[]} items Items.
 * @returns {number} Total.
 */
export const shoppingTotal = (items: ShoppingItem[]) => sumOf(items, (item) => shoppingCost(item) ?? 0);

/**
 * List as plain text, to copy in a message: the categories (or stores) indented as their tree, a box per item
 * (ticked when bought), quantity, people, price and link; the estimated total at the end.
 * @param {ShoppingList} list List.
 * @param {ShoppingRow<ShoppingItem>[]} rows Rows of the list.
 * @param {{ members: Map<string, string>, relations: Map<string, string> }} people Names by id.
 * @returns {string} Text.
 */
export function shoppingText(list: ShoppingList, rows: ShoppingRow<ShoppingItem>[], people: { members: Map<string, string>; relations: Map<string, string> }): string {
  const lines = [list.label];
  for (const row of rows) {
    const indent = '  '.repeat(row.depth);
    if (row.kind === 'group') {
      if (row.depth === 0) lines.push('');
      lines.push(`${indent}${row.label} :`);
      continue;
    }
    const { item } = row;
    const cost = shoppingCost(item);
    const details = [fmt.quantity(item), peopleText(item, people) ? `pour ${peopleText(item, people)}` : '', cost !== null ? fmt.money(cost) : ''].filter(Boolean).join(' · ');
    lines.push(`${indent}${item.purchasedAt ? '☑' : '☐'} ${item.label}${details ? ` (${details})` : ''}`);
    if (item.note) lines.push(`${indent}    ${item.note}`);
    if (item.url) lines.push(`${indent}    ${item.url}`);
  }
  lines.push('');
  const total = shoppingTotal(list.items);
  if (total) lines.push(`Total estimé : ${fmt.money(total)}`);
  return lines.join('\n').trim();
}

/**
 * A list as a PDF table (built by the API, as the tables of the app): the categories as a tree, the estimated total
 * as subtitle.
 * @param {ShoppingList} list List.
 * @param {ShoppingRow<ShoppingItem>[]} tableRows Rows of the list (the categories as a tree).
 * @param {{ members: Map<string, string>, relations: Map<string, string> }} people Names by id.
 * @returns {PdfTable} Table of the PDF.
 */
export function shoppingPdfTable(list: ShoppingList, tableRows: ShoppingRow<ShoppingItem>[], people: { members: Map<string, string>; relations: Map<string, string> }): PdfTable {
  const total = shoppingTotal(list.items);
  const rows = tableRows.map((row): PdfTableRow => {
    if (row.kind === 'group') return { kind: 'group', depth: row.depth, cells: [row.label] };
    const { item } = row;
    const cost = shoppingCost(item);
    return {
      kind: 'row',
      depth: row.depth,
      cells: [item.purchasedAt ? 'Oui' : '', item.label, fmt.quantity(item), peopleText(item, people), [item.note, item.url].filter(Boolean).join('\n'), cost !== null ? fmt.money(cost) : ''],
    };
  });
  return {
    title: list.label,
    subtitle: total ? `Total estimé : ${fmt.money(total)}` : '',
    columns: ['Acheté', 'Produit', 'À acheter', 'Bénéficiaires', 'Note', 'Prix estimé'],
    rows,
    align: ['left', 'left', 'right', 'left', 'left', 'right'],
  };
}
