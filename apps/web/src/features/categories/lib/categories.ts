import { capitalize, CATEGORY_USAGES, CATEGORY_USAGE_WORDS, countOf, countWith, shownCategoryColor, subtreeOf, usableFor, type CategoryUsage, type CategoryUsageFlags } from '@ordo/shared';
import type { CategoryUses } from '../api';

/** A category as a feature reads it: its usages, whether it is archived, its parent and its color (none: its parent's). */
type UsableCategory = Partial<CategoryUsageFlags> & { id: string; archived: boolean; parentId: string | null; color: string | null };

/**
 * Categories usable for a feature (its settings list): the others are left out. A sub-category is usable only for what
 * its parent is, so the tree stays whole.
 * @param {readonly C[]} categories Every category.
 * @param {CategoryUsage} usage Feature.
 * @returns {C[]} Those usable for it.
 */
export function usableCategories<C extends Partial<CategoryUsageFlags>>(categories: readonly C[], usage: CategoryUsage): C[] {
  return categories.filter((category) => usableFor(category, usage));
}

/**
 * Categories as a feature shows and offers them: every one (its items may keep one no longer usable for it), each with
 * the color it is shown with (`shownCategoryColor`), those not usable for it read as archived (shown on the items having them,
 * never offered for a new choice).
 * @param {readonly C[]} categories Every category.
 * @param {CategoryUsage} usage Feature.
 * @returns {(C & { color: string })[]} Categories, those not usable archived.
 */
export function categoriesShownFor<C extends UsableCategory>(categories: readonly C[], usage: CategoryUsage): (C & { color: string })[] {
  const byId = new Map(categories.map((category) => [category.id, category]));
  return categories.map((category) => ({ ...category, color: shownCategoryColor(byId, category), archived: category.archived || !usableFor(category, usage) }));
}

/**
 * Parts joined in words: « a, b et c ».
 * @param {string[]} parts Parts.
 * @returns {string} Text.
 */
export const joined = (parts: string[]): string => (parts.length > 1 ? `${parts.slice(0, -1).join(', ')} et ${parts.at(-1)}` : (parts[0] ?? ''));

/** What uses a category in one feature, in words: its count in the uses, its usage, its words (« 3 évènements »). */
const USE_PARTS: readonly { usage: CategoryUsage; words: (uses: CategoryUses) => string }[] = [
  { usage: 'EVENTS', words: (uses) => (uses.events ? countOf(uses.events, 'évènement') : '') },
  { usage: 'TASKS', words: (uses) => (uses.tasks ? countOf(uses.tasks, 'tâche') : '') },
  { usage: 'ROUTINES', words: (uses) => (uses.routines ? countOf(uses.routines, 'routine') : '') },
  { usage: 'PROJECTS', words: (uses) => (uses.projects ? countOf(uses.projects, 'projet') : '') },
  { usage: 'LISTS', words: (uses) => (uses.lists ? countOf(uses.lists, 'liste') : '') },
  { usage: 'TREASURY', words: (uses) => (uses.treasuryEntries ? countOf(uses.treasuryEntries, 'mouvement') : '') },
  { usage: 'TREASURY', words: (uses) => (uses.treasuryLines ? countOf(uses.treasuryLines, 'ligne de répartition', 'lignes de répartition') : '') },
  { usage: 'TREASURY', words: (uses) => (uses.treasuryBudgets ? countOf(uses.treasuryBudgets, 'budget') : '') },
  { usage: 'TREASURY', words: (uses) => (uses.invoiceSettings ? 'les réglages de facturation' : '') },
  { usage: 'SHOPPING', words: (uses) => (uses.products ? countOf(uses.products, 'produit') : '') },
  { usage: 'SHOPPING', words: (uses) => (uses.shoppingItems ? countOf(uses.shoppingItems, 'élément de liste', 'éléments de listes') : '') },
];

/** The part of the budgets in `USE_PARTS`: told apart in a deletion. */
const BUDGETS_PART = USE_PARTS[7];

/**
 * Items of every feature having a category, in words (« 3 évènements », « 2 tâches », « 1 produit »), the budgets apart
 * unless asked.
 * @param {CategoryUses} uses What uses it.
 * @param {{ budgets?: boolean }} [options] The budgets counted too. Optional. Default = apart.
 * @returns {string[]} Parts, empty without any.
 */
export function usedBy(uses: CategoryUses, { budgets = false }: { budgets?: boolean } = {}): string[] {
  return USE_PARTS.filter((part) => budgets || part !== BUDGETS_PART)
    .map((part) => part.words(uses))
    .filter(Boolean);
}

/**
 * What a category no longer usable for a feature leaves to the items of that feature having it, in words: they keep it,
 * it is no longer offered (« Les 12 tâches qui l’ont la gardent ; elle n’est plus proposée. »).
 * @param {CategoryUses} uses What uses it.
 * @param {CategoryUsage} usage Feature.
 * @returns {string} Text.
 */
export function keptBy(uses: CategoryUses, usage: CategoryUsage): string {
  const parts = USE_PARTS.filter((part) => part.usage === usage)
    .map((part) => part.words(uses))
    .filter(Boolean);
  if (!parts.length) return 'Elle n’est plus proposée.';
  const one = parts.length === 1 && /^1 /.test(parts[0]);
  const text = parts.length === 1 && /^\d/.test(parts[0]) && !one ? `Les ${parts[0]}` : capitalize(joined(parts));
  return `${text} qui ${one ? 'l’a la garde' : 'l’ont la gardent'} ; elle n’est plus proposée.`;
}

/**
 * What merging a category into another does, in words: what passes to the kept one (« 3 évènements et 1 budget passent
 * à « Nourriture » »), the merged one deleted, its sub-categories moved (one of a label already there merged in turn),
 * the usages united (within those of the parent of the kept one), the budgets that then have the same categories added
 * up in the report.
 * @param {CategoryUses} uses What uses the merged category.
 * @param {string} from Full name of the merged category.
 * @param {string} into Full name of the kept category.
 * @param {{ underParent?: boolean }} [options] The kept one is a sub-category. Optional. Default = at the top level.
 * @returns {string} Text.
 */
export function mergeRisks(uses: CategoryUses, from: string, into: string, { underParent = false }: { underParent?: boolean } = {}): string {
  const items = usedBy(uses, { budgets: true });
  const passing = items.length ? `${joined(items)} ${items.length > 1 || !/^1 /.test(items[0]) ? 'passent' : 'passe'} à « ${into} » ; ` : '';
  const many = uses.subCategories > 1;
  const children = uses.subCategories
    ? ` ${many ? `Ses ${countOf(uses.subCategories, 'sous-catégorie')} passent` : 'Sa sous-catégorie passe'} sous « ${into} » ; ${many ? 'celles d’un libellé qu’elle a déjà y sont fusionnées' : 'elle y est fusionnée si elle en a déjà une de ce libellé'}.`
    : '';
  const usable = ` « ${into} » devient utilisable pour tout ce pour quoi « ${from} » l’était${underParent ? ', dans la limite de ce que permet sa catégorie parente' : ''}.`;
  const budgets = uses.treasuryBudgets ? ' Les budgets qui ont alors les mêmes catégories s’additionnent dans le rapport des budgets.' : '';
  return `${passing}« ${from} » est supprimée.${children}${usable}${budgets}`;
}

/** A category of the tree, as the changes of its usages read it: its parent and its usages. */
type UsageNode = Partial<CategoryUsageFlags> & { id: string; parentId: string | null };

/**
 * Sub-categories of a category, at every level, parents before their children.
 * @param {readonly C[]} categories Every category.
 * @param {string} id Category.
 * @returns {C[]} Its sub-categories.
 */
function descendantsOf<C extends UsageNode>(categories: readonly C[], id: string): C[] {
  const byId = new Map(categories.map((category) => [category.id, category]));
  return [...subtreeOf(categories, id, false)].flatMap((child) => byId.get(child) ?? []);
}

/**
 * Whether a usage of a sub-category cannot be checked: its parent is not usable for it (its box disabled, its tooltip
 * `parentNotUsableMessage`).
 * @param {readonly C[]} categories Every category.
 * @param {C} category Category.
 * @param {CategoryUsage} usage Usage.
 * @returns {boolean} Locked by its parent.
 */
export function usageLockedByParent<C extends UsageNode>(categories: readonly C[], category: C, usage: CategoryUsage): boolean {
  const parent = category.parentId ? categories.find((other) => other.id === category.parentId) : undefined;
  return Boolean(parent && !usableFor(parent, usage));
}

/**
 * What unchecking a usage on a category takes: its sub-categories usable for it lose it too (the database unchecks
 * them), parents before their children.
 * @param {readonly C[]} categories Every category.
 * @param {string} id Category.
 * @param {CategoryUsage} usage Usage unchecked.
 * @returns {C[]} Sub-categories losing it.
 */
export const descendantsLosing = <C extends UsageNode>(categories: readonly C[], id: string, usage: CategoryUsage): C[] =>
  descendantsOf(categories, id).filter((child) => usableFor(child, usage));

/**
 * What putting a category under another parent takes: the usages it has that the parent has not (none at the top
 * level), and its sub-categories losing one of them too.
 * @param {readonly C[]} categories Every category.
 * @param {string} id Category moved.
 * @param {string | null} parentId New parent (null: the top level).
 * @returns {{ usages: CategoryUsage[], descendants: number }} Usages lost, and how many of its sub-categories lose one.
 */
export function usagesLostByMove<C extends UsageNode>(categories: readonly C[], id: string, parentId: string | null): { usages: CategoryUsage[]; descendants: number } {
  const category = categories.find((other) => other.id === id);
  const parent = parentId ? categories.find((other) => other.id === parentId) : undefined;
  if (!category || !parent || category.parentId === parentId) return { usages: [], descendants: 0 };
  const usages = CATEGORY_USAGES.filter((usage) => usableFor(category, usage) && !usableFor(parent, usage));
  const descendants = descendantsOf(categories, id).filter((child) => usages.some((usage) => usableFor(child, usage))).length;
  return { usages, descendants };
}

/**
 * Usages a category (and some of its sub-categories) will no longer have, in words: « « Maison » et ses 3
 * sous-catégories ne seront plus utilisables pour : Tâches. ».
 * @param {string} path Full name of the category.
 * @param {readonly CategoryUsage[]} usages Usages lost.
 * @param {number} descendants Its sub-categories losing one of them.
 * @returns {string} Text.
 */
export function usageLossMessage(path: string, usages: readonly CategoryUsage[], descendants: number): string {
  const labels = joined(usages.map((usage) => CATEGORY_USAGE_WORDS[usage].label));
  if (!descendants) return `« ${path} » ne sera plus utilisable pour : ${labels}.`;
  return `« ${path} » et ${countWith(descendants, 'sous-catégorie', ['sa', 'ses'])} ne seront plus utilisables pour : ${labels}.`;
}

/**
 * Words of a feature after « Retirer » or « retirée » (« des tâches », « de la trésorerie »).
 * @param {CategoryUsage} usage Feature.
 * @returns {string} Words.
 */
export const fromUsage = (usage: CategoryUsage): string => CATEGORY_USAGE_WORDS[usage].of.replace(/^les /, 'des ').replace(/^la /, 'de la ');

/**
 * Whether « Supprimer » in the settings of a feature only takes the category from it (« Retirer des tâches »): it is
 * usable for another feature too. Else it is deleted, as from the page of every category.
 * @param {Partial<CategoryUsageFlags>} category Category.
 * @param {CategoryUsage} usage Feature of the settings.
 * @returns {boolean} Usable elsewhere too.
 */
export const usableElsewhere = (category: Partial<CategoryUsageFlags>, usage: CategoryUsage): boolean => CATEGORY_USAGES.some((other) => other !== usage && usableFor(category, other));

/**
 * Message of a creation in a feature that found a category of the same label at the same level, made usable for it.
 * @param {string} label Label of the category.
 * @param {CategoryUsage} usage Feature.
 * @returns {string} Message.
 */
export const existingMadeUsable = (label: string, usage: CategoryUsage): string => `« ${label} » existait déjà : elle est maintenant utilisable pour ${CATEGORY_USAGE_WORDS[usage].of}.`;
