import type { ListInput, ListItemInput } from '@ordo/shared';
import { idsOfKind } from '../../../components/people/people-keys';
import { conservationOf } from '../../shopping/lib/conservation';
import * as fmt from '../../../lib/format';

/**
 * Input of a list as it is, with some fields changed.
 * @param {{ label: string, color?: string | null, note?: string | null, portions?: number | null, projectId?: string | null, categoryIds: string[] }} list List.
 * @param {Partial<ListInput>} change Changed fields.
 * @returns {ListInput} Input.
 */
export const listInput = (
  list: { label: string; color?: string | null; note?: string | null; portions?: number | null; projectId?: string | null; categoryIds: string[] },
  change: Partial<ListInput>,
): ListInput => ({
  label: list.label,
  color: list.color ?? null,
  note: list.note ?? null,
  portions: list.portions ?? null,
  projectId: list.projectId ?? null,
  categoryIds: list.categoryIds,
  ...change,
});

/**
 * Fields of an item added in a group of a list or checklist table: the value of the group (its category, unit, store…),
 * none for the group without value; null when an item cannot be given it (a product, done, a quantity…), so no add
 * row in it.
 * @param {string} columnId Column the table is grouped by.
 * @param {string} key Key of the group ('' for the one without value).
 * @returns {Partial<ListItemInput> | null} Fields, null when nothing can be added in it.
 */
export function itemGroupFields(columnId: string, key: string): Partial<ListItemInput> | null {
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
    // A new item has no product, is not done, has no source list.
    case 'product':
    case 'done':
      return yes ? null : {};
    default:
      return key ? null : {};
  }
}

/**
 * « 250 g » of an item of a list, « × 2 » of a list it contains (empty: no quantity).
 * @param {{ childListId?: string | null, multiplier?: number | null, quantity?: number | null, unit?: string | null }} item Line of a list.
 * @returns {string} Text.
 */
export const listLineAmount = (item: { childListId?: string | null; multiplier?: number | null; quantity?: number | null; unit?: string | null }): string =>
  item.childListId ? `× ${fmt.number(item.multiplier ?? 1)}` : fmt.quantity(item);
