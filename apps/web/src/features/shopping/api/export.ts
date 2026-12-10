import { postTablePdf } from '../../../api/exports';
import type { ShoppingItem, ShoppingList } from '.';
import { shoppingPdfTable } from '../lib/export';
import type { ShoppingRow } from '../lib/shopping-format';

/**
 * Downloads a list as PDF (built by the API, as the tables of the app; its content: `shoppingPdfTable`).
 * @param {ShoppingList} list List.
 * @param {ShoppingRow<ShoppingItem>[]} tableRows Rows of the list (the categories as a tree).
 * @param {{ members: Map<string, string>, relations: Map<string, string> }} people Names by id.
 * @returns {Promise<void>}
 */
export async function downloadShoppingPdf(list: ShoppingList, tableRows: ShoppingRow<ShoppingItem>[], people: { members: Map<string, string>; relations: Map<string, string> }): Promise<void> {
  await postTablePdf(shoppingPdfTable(list, tableRows, people));
}
