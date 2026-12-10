import type { SheetInput, SheetItemInput } from '@ordo/shared';
import { idsOfKind } from '../../../components/people/people-keys';
import { conservationOf } from '../../shopping/lib/conservation';
import * as fmt from '../../../lib/format';

/**
 * Input of a sheet as it is, with some fields changed.
 * @param {{ label: string, color?: string | null, note?: string | null, portions?: number | null, projectId?: string | null, categoryIds: string[] }} sheet Sheet.
 * @param {Partial<SheetInput>} change Changed fields.
 * @returns {SheetInput} Input.
 */
export const sheetInput = (
  sheet: { label: string; color?: string | null; note?: string | null; portions?: number | null; projectId?: string | null; categoryIds: string[] },
  change: Partial<SheetInput>,
): SheetInput => ({
  label: sheet.label,
  color: sheet.color ?? null,
  note: sheet.note ?? null,
  portions: sheet.portions ?? null,
  projectId: sheet.projectId ?? null,
  categoryIds: sheet.categoryIds,
  ...change,
});

/**
 * Fields of an item added in a group of a sheet or checklist table: the value of the group (its category, unit, store…),
 * none for the group without value; null when an item cannot be given it (a product, done, a quantity…), so no add
 * row in it.
 * @param {string} columnId Column the table is grouped by.
 * @param {string} key Key of the group ('' for the one without value).
 * @returns {Partial<SheetItemInput> | null} Fields, null when nothing can be added in it.
 */
export function itemGroupFields(columnId: string, key: string): Partial<SheetItemInput> | null {
  const yes = key === 'yes';
  switch (columnId) {
    case 'category':
      return { categoryId: key || null };
    case 'unit':
      return { unitId: key || null };
    case 'store':
      return { storeId: key || null };
    case 'consumable':
      return { consumable: yes };
    case 'optional':
      return { optional: yes };
    case 'conservation':
      return conservationOf(key);
    case 'people':
      return { memberIds: idsOfKind(key ? [key] : [], 'member'), relationIds: idsOfKind(key ? [key] : [], 'relation') };
    // A new item has no product, is not done, has no source sheet.
    case 'product':
    case 'done':
      return yes ? null : {};
    default:
      return key ? null : {};
  }
}

/**
 * « 250 g » of an item of a sheet, « × 2 » of a sheet it contains (empty: no quantity).
 * @param {{ childSheetId?: string | null, multiplier?: number | null, quantity?: number | null, unit?: string | null }} item Line of a sheet.
 * @returns {string} Text.
 */
export const sheetLineAmount = (item: { childSheetId?: string | null; multiplier?: number | null; quantity?: number | null; unit?: string | null }): string =>
  item.childSheetId ? `× ${fmt.number(item.multiplier ?? 1)}` : fmt.quantity(item);
