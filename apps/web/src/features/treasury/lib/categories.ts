import { multiValues, withArchived, type ColumnChoice, type DataColumn } from '../../../components/data-table/table/data-table';
import { categoryGroups, categoryOptions as treeCategoryOptions } from '../../../components/tree/category-tree';
import { type TreeOption } from '../../../components/tree/tree-select';
import type { TreasuryCategory } from '../api';
import { unarchived } from '../../../lib/archive';
import { collator } from '../../../lib/text';

export { categoryPaths, categoryTree } from '../../../components/tree/category-tree';

/**
 * Select options of the categories, in tree order (treeSelectProps), as the generic tree. Archived categories are not
 * offered (greyed out above sub-categories offered), except the current value(s).
 * @param {readonly TreasuryCategory[]} categories All categories.
 * @param {string} [exclude] Category left out with its sub-categories (a category cannot be its own parent). Optional.
 * @param {string | readonly (string | null | undefined)[] | null} [keep] Current value(s), offered even when archived. Optional.
 * @returns {TreeOption[]} Options.
 */
export function categoryOptions(categories: readonly TreasuryCategory[], exclude?: string, keep?: string | readonly (string | null | undefined)[] | null): TreeOption[] {
  const offered = new Set(unarchived(categories, keep).map((category) => category.id));
  return treeCategoryOptions(categories, exclude, (id) => offered.has(id));
}

/**
 * Choices of a column filter on the categories, in tree order: all of them (archived ones keep their labels), the
 * archived flagged so the filter offers them only while they are in it.
 * @param {readonly TreasuryCategory[]} categories All categories.
 * @returns {ColumnChoice[]} Choices.
 */
export function categoryChoices(categories: readonly TreasuryCategory[]): ColumnChoice[] {
  return withArchived(
    categoryOptions(
      categories,
      undefined,
      categories.map((category) => category.id),
    ),
    categories,
  );
}

/**
 * Some categories (a set) with their full paths, sorted by path: what a cell lists, one under the other.
 * @param {ReadonlyMap<string, string>} paths Full path of each category, by id (`categoryPaths`).
 * @param {readonly string[]} ids Categories.
 * @returns {{ id: string, label: string }[]} Categories known, each once.
 */
export function categorySetItems(paths: ReadonlyMap<string, string>, ids: readonly string[]): { id: string; label: string }[] {
  return [...new Set(ids)]
    .map((id) => ({ id, label: paths.get(id) ?? '' }))
    .filter((item) => item.label)
    .sort((a, b) => collator.compare(a.label, b.label));
}

/**
 * Full paths of some categories (a set), sorted (`categorySetItems`).
 * @param {ReadonlyMap<string, string>} paths Full path of each category, by id (`categoryPaths`).
 * @param {readonly string[]} ids Categories.
 * @returns {string[]} Paths.
 */
export function categorySetPaths(paths: ReadonlyMap<string, string>, ids: readonly string[]): string[] {
  return categorySetItems(paths, ids).map((item) => item.label);
}

/**
 * Name of a budget: the full paths of its categories, sorted, joined by « + » (« Budget » without any known).
 * @param {ReadonlyMap<string, string>} paths Full path of each category, by id (`categoryPaths`).
 * @param {readonly string[]} ids Categories of the budget.
 * @returns {string} Name.
 */
export function budgetName(paths: ReadonlyMap<string, string>, ids: readonly string[]): string {
  return categorySetPaths(paths, ids).join(' + ') || 'Budget';
}

/**
 * Column « Catégories » of a table of the treasury (entries, lines, budgets): the categories of a row one under the
 * other (by path), sorted by them, filtered on several (a row matches when it has one of those chosen), grouped in
 * their tree (a row in each of its groups; none: « Sans catégorie »), changed on a selection (`bulk`).
 * @param {readonly TreasuryCategory[]} categories All categories.
 * @param {ReadonlyMap<string, string>} paths Full path of each category, by id (`categoryPaths`).
 * @param {(row: R) => readonly string[]} idsOf Categories of a row.
 * @param {Partial<DataColumn<R>>} [options] Fields of its own (its id, `locked`…). Optional.
 * @returns {DataColumn<R>} Column.
 */
export function categoriesColumn<R>(categories: readonly TreasuryCategory[], paths: ReadonlyMap<string, string>, idsOf: (row: R) => readonly string[], options: Partial<DataColumn<R>> = {}): DataColumn<R> {
  const names = (row: R) => categorySetPaths(paths, idsOf(row));
  return {
    id: 'category',
    bulk: true,
    label: 'Catégories',
    size: 180,
    sortValue: (row) => names(row).join(', ') || null,
    ...multiValues(names),
    filter: { kind: 'choices', value: (row) => [...idsOf(row)], options: categoryChoices(categories) },
    groupTree: categoryGroups(categories),
    groupNoneLabel: 'Sans catégorie',
    ...options,
  };
}
