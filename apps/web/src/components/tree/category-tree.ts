import { childrenByParent, LEVEL, lineageOf, mapById } from '@ordo/shared';
import { treeOptions, type TreeOption } from './tree-select';
import type { TreeGroup } from '../data-table/table/data-table';
import { collator } from '../../lib/text';

/** Category of a tree (shopping, routines…): a label, an optional color and a parent. */
export interface TreeCategory {
  id: string;
  label: string;
  color?: string | null;
  /** Image shown as its avatar. Optional. */
  iconUrl?: string | null;
  parentId?: string | null;
  /** Manual order among its siblings (by label when equal). Optional. */
  position?: number;
}

/** Category placed in its tree. */
export interface PlacedCategory<C extends TreeCategory> {
  category: C;
  /** 0 for a top-level category. */
  depth: number;
  /** "Parent › Enfant". */
  path: string;
  /** Its color, or the one of its closest parent with one. */
  color: string | null;
}

/**
 * Order of siblings: manual position, then label.
 * @param {TreeCategory} a Category.
 * @param {TreeCategory} b Category.
 * @returns {number} Comparison.
 */
const bySiblingOrder = (a: TreeCategory, b: TreeCategory) => (a.position ?? 0) - (b.position ?? 0) || collator.compare(a.label, b.label);

/**
 * Categories in tree order: each one followed by its sub-categories, in their manual order (then by label).
 * @param {readonly C[]} categories All categories.
 * @returns {PlacedCategory<C>[]} Placed categories.
 */
export function categoryTree<C extends TreeCategory>(categories: readonly C[]): PlacedCategory<C>[] {
  const children = childrenByParent(categories);
  const placed: PlacedCategory<C>[] = [];
  /**
   * Adds the sub-categories of a parent, recursively.
   * @param {string | null} parent Parent id, null for the top level.
   * @param {number} depth Depth of the children.
   * @param {string} prefix Path of the parent.
   * @param {string | null} inherited Color of the parent.
   * @returns {void}
   */
  const visit = (parent: string | null, depth: number, prefix: string, inherited: string | null) => {
    for (const category of [...(children.get(parent) ?? [])].sort(bySiblingOrder)) {
      const path = prefix ? `${prefix}${LEVEL}${category.label}` : category.label;
      const color = category.color ?? inherited;
      placed.push({ category, depth, path, color });
      visit(category.id, depth + 1, path, color);
    }
  };
  visit(null, 0, '', null);
  return placed;
}

/**
 * Select options of the categories, in tree order, each label indented under its parent (treeSelectProps).
 * @param {readonly TreeCategory[]} categories All categories.
 * @param {string} [exclude] Category left out with its sub-categories (the one edited). Optional.
 * @param {(id: string) => boolean} [offered] Whether a category can be chosen (the others show greyed out above those that can). Optional.
 * @returns {TreeOption[]} Options.
 */
export function categoryOptions(categories: readonly TreeCategory[], exclude?: string, offered?: (id: string) => boolean): TreeOption[] {
  return treeOptions(
    categoryTree(categories).map(({ category, color }) => ({ id: category.id, parentId: category.parentId ?? null, label: category.label, color, iconUrl: category.iconUrl })),
    offered,
    new Set(exclude ? [exclude] : []),
  );
}

/**
 * Groups of a column of categories (its `groupTree`), in tree order: each category under its parent, with its color
 * or the one of its closest parent with one.
 * @param {readonly TreeCategory[]} categories All categories.
 * @returns {TreeGroup[]} Groups.
 */
export function categoryGroups(categories: readonly TreeCategory[]): TreeGroup[] {
  return categoryTree(categories).map(({ category, color }) => ({ key: category.id, label: category.label, color, parentKey: category.parentId ?? null }));
}

/**
 * Full path of each category, by id.
 * @param {readonly TreeCategory[]} categories All categories.
 * @returns {Map<string, string>} "Parent › Enfant", by id.
 */
export function categoryPaths(categories: readonly TreeCategory[]): Map<string, string> {
  return new Map(categoryTree(categories).map((placed) => [placed.category.id, placed.path]));
}

/** Where a dragged category is dropped on another one: before it, after it or under it (last). */
export type TreePlace = 'BEFORE' | 'AFTER' | 'INSIDE';

/**
 * Parent and index among its new siblings of a category dropped on another one; null when the move is not allowed
 * (on itself or one of its sub-categories) or changes nothing.
 * @param {readonly TreeCategory[]} categories All categories (of the tree).
 * @param {string} id Dragged category.
 * @param {string} targetId Category dropped on.
 * @param {TreePlace} place Where.
 * @returns {{ parentId: string | null, index: number } | null} Destination.
 */
export function treeDestination(categories: readonly TreeCategory[], id: string, targetId: string, place: TreePlace): { parentId: string | null; index: number } | null {
  const byId = mapById(categories);
  const moved = byId.get(id);
  const target = byId.get(targetId);
  if (!moved || !target) return null;
  // Dropped on itself or under itself.
  if (lineageOf(byId, targetId).some((category) => category.id === id)) return null;
  const parentOf = (category: TreeCategory) => (category.parentId && byId.has(category.parentId) ? category.parentId : null);
  const parentId = place === 'INSIDE' ? target.id : parentOf(target);
  const siblings = categories.filter((category) => parentOf(category) === parentId).sort(bySiblingOrder);
  const others = siblings.filter((category) => category.id !== id);
  const at = others.findIndex((category) => category.id === targetId);
  const index = place === 'INSIDE' ? others.length : place === 'BEFORE' ? at : at + 1;
  if (parentId === parentOf(moved) && siblings.findIndex((category) => category.id === id) === index) return null;
  return { parentId, index };
}

/**
 * Index among every sibling under a parent of a row put at an index among some of them only (those shown: the
 * archived ones hidden, the categories usable for a feature): just before the sibling shown at that index, else just
 * after the last one shown (first when none is). The server counts every sibling.
 * @param {readonly C[]} categories Every category of the tree (the siblings counted).
 * @param {(category: C) => boolean} shown Whether a sibling is shown.
 * @param {string} id Row moved (left out).
 * @param {string | null} parentId New parent (null: the top level).
 * @param {number} index Index among the siblings shown.
 * @returns {number} Index among every sibling.
 */
export function indexAmongSiblings<C extends TreeCategory>(categories: readonly C[], shown: (category: C) => boolean, id: string, parentId: string | null, index: number): number {
  const siblings = categoryTree(categories)
    .map(({ category }) => category)
    .filter((other) => other.id !== id && (other.parentId ?? null) === parentId);
  const shownSiblings = siblings.filter(shown);
  const before = shownSiblings[index];
  const last = shownSiblings[shownSiblings.length - 1];
  return before ? siblings.indexOf(before) : last ? siblings.indexOf(last) + 1 : 0;
}

/**
 * Categories after a move (for the optimistic update of a cache): the moved one under its new parent, its new
 * siblings renumbered.
 * @param {readonly C[]} categories All categories.
 * @param {string} id Moved category.
 * @param {string | null} parentId New parent.
 * @param {number} [index] Index among its new siblings; last when omitted. Optional.
 * @returns {C[]} Categories.
 */
export function moveInTree<C extends TreeCategory>(categories: readonly C[], id: string, parentId: string | null, index?: number | null): C[] {
  const moved = categories.find((category) => category.id === id);
  if (!moved) return [...categories];
  const siblings = categories.filter((category) => category.id !== id && (category.parentId ?? null) === parentId).sort(bySiblingOrder);
  siblings.splice(index === null || index === undefined ? siblings.length : Math.max(0, Math.min(index, siblings.length)), 0, moved);
  const positions = new Map(siblings.map((category, position) => [category.id, position]));
  return categories.map((category) => {
    const position = positions.get(category.id);
    if (position === undefined) return category;
    return { ...category, position, ...(category.id === id && { parentId }) };
  });
}
