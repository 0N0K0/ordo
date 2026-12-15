import { capitalize, CATEGORY_USAGE_FIELDS, CATEGORY_USAGES, CATEGORY_USAGE_WORDS, countOf, countWith, shownCategoryColor, subtreeOf, usableFor, type CategoryUsage, type CategoryUsageFlags } from '@ordo/shared';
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
  return partsWhere(uses, (part) => budgets || part !== BUDGETS_PART);
}

/**
 * Parts of `USE_PARTS` kept by a test, in words, those without any item left out.
 * @param {CategoryUses} uses What uses it.
 * @param {(part: (typeof USE_PARTS)[number]) => boolean} keep Parts kept.
 * @returns {string[]} Parts.
 */
function partsWhere(uses: CategoryUses, keep: (part: (typeof USE_PARTS)[number]) => boolean): string[] {
  return USE_PARTS.filter(keep)
    .map((part) => part.words(uses))
    .filter(Boolean);
}

/**
 * Whether parts in words name a single item (« 1 tâche »), for the agreement of the verb.
 * @param {readonly string[]} parts Parts.
 * @returns {boolean} A single item.
 */
const singleItem = (parts: readonly string[]): boolean => parts.length === 1 && /^1 /.test(parts[0]);

/**
 * What a category no longer usable for a feature leaves to the items of that feature having it, in words: they keep it,
 * it is no longer offered (« Les 12 tâches qui l’ont la gardent ; elle n’est plus proposée. »).
 * @param {CategoryUses} uses What uses it.
 * @param {CategoryUsage} usage Feature.
 * @returns {string} Text.
 */
export function keptBy(uses: CategoryUses, usage: CategoryUsage): string {
  const parts = partsWhere(uses, (part) => part.usage === usage);
  if (!parts.length) return 'Elle n’est plus proposée.';
  const one = singleItem(parts);
  const text = parts.length === 1 && /^\d/.test(parts[0]) && !one ? `Les ${parts[0]}` : capitalize(joined(parts));
  return `${text} qui ${one ? 'l’a la garde' : 'l’ont la gardent'} ; elle n’est plus proposée.`;
}

/**
 * Items of the other features than one having a category, in words (« 3 tâches », « 1 produit »): they keep it when it
 * is taken from that feature.
 * @param {CategoryUses} uses What uses it.
 * @param {CategoryUsage} usage Feature.
 * @returns {string[]} Parts, empty without any.
 */
export const keptElsewhereBy = (uses: CategoryUses, usage: CategoryUsage): string[] => partsWhere(uses, (part) => part.usage !== usage);

/**
 * What the items of the other features having a category keep when it is taken from one, in words (« 3 tâches et 1
 * produit la gardent aussi. »); empty without any.
 * @param {CategoryUses} uses What uses it.
 * @param {CategoryUsage} usage Feature it is taken from.
 * @returns {string} Text.
 */
export function keptElsewhere(uses: CategoryUses, usage: CategoryUsage): string {
  const parts = keptElsewhereBy(uses, usage);
  if (!parts.length) return '';
  return `${capitalize(joined(parts))} ${singleItem(parts) ? 'la garde' : 'la gardent'} aussi.`;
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
 * Why « Retirer des … » is not a deletion, in words: « « Sport » sert aussi ailleurs : elle est retirée des tâches
 * seulement. ».
 * @param {string} path Full name of the category.
 * @param {CategoryUsage} usage Feature it is taken from.
 * @returns {string} Text.
 */
export const retiredOnly = (path: string, usage: CategoryUsage): string => `« ${path} » sert aussi ailleurs : elle est retirée ${fromUsage(usage)} seulement.`;

/**
 * « Supprimer » clicked in the settings of a feature on a category usable for it only: what uses it counted now; the
 * deletion confirmed (the counts given back, for its dialog) when nothing of another feature keeps it; else taken from
 * the feature (`retire`, the « Retirer des … » announcement), or, archived, told (`tell`) and nothing done (restored or
 * deleted from the page « Catégories »). A count that fails: nothing done (the failure is told by `count`).
 * @param {Partial<CategoryUsageFlags> & { archived: boolean }} category Category.
 * @param {CategoryUsage} usage Feature of the settings.
 * @param {string} path Full name of the category.
 * @param {object} actions What it does.
 * @param {(id: string) => Promise<CategoryUses>} actions.count Counts what uses it.
 * @param {(uses: CategoryUses) => Promise<void>} actions.retire Takes it from the feature, announced.
 * @param {(title: string, line: string) => void} actions.tell Tells why nothing is done.
 * @returns {Promise<CategoryUses | null>} Counts when the deletion is to be confirmed, else null.
 */
export async function featureDeletion(
  category: Partial<CategoryUsageFlags> & { id: string; archived: boolean },
  usage: CategoryUsage,
  path: string,
  { count, retire, tell }: { count: (id: string) => Promise<CategoryUses>; retire: (uses: CategoryUses) => Promise<void>; tell: (title: string, line: string) => void },
): Promise<CategoryUses | null> {
  let uses: CategoryUses;
  try {
    uses = await count(category.id);
  } catch {
    return null;
  }
  const removal = removalIn(category, usage, uses);
  if (removal === 'DELETE') return uses;
  if (removal === 'NONE') tell(`« ${path} » sert ailleurs`, `${keptElsewhere(uses, usage)} Restaurez-la ou supprimez-la depuis la page « Catégories ».`);
  else await retire(uses);
  return null;
}

/**
 * Whether a category is usable for another feature than one (« Retirer des tâches » instead of « Supprimer » in its
 * settings).
 * @param {Partial<CategoryUsageFlags>} category Category.
 * @param {CategoryUsage} usage Feature of the settings.
 * @returns {boolean} Usable elsewhere too.
 */
export const usableElsewhere = (category: Partial<CategoryUsageFlags>, usage: CategoryUsage): boolean => CATEGORY_USAGES.some((other) => other !== usage && usableFor(category, other));

/**
 * What « Supprimer » becomes in the settings of a feature: the deletion when the category serves only it; else, active,
 * « Retirer des … » (that usage only); archived, nothing (restored or deleted from the page « Catégories »). It serves
 * elsewhere when it is usable for another feature, or, its uses counted, when items of another feature keep it.
 * @param {Partial<CategoryUsageFlags> & { archived: boolean }} category Category.
 * @param {CategoryUsage} usage Feature of the settings.
 * @param {CategoryUses} [uses] What uses it, once counted (`categoryUses`). Optional. Default = not counted: its usages only.
 * @returns {'DELETE' | 'REMOVE_USAGE' | 'NONE'} Action.
 */
export function removalIn(category: Partial<CategoryUsageFlags> & { archived: boolean }, usage: CategoryUsage, uses?: CategoryUses): 'DELETE' | 'REMOVE_USAGE' | 'NONE' {
  if (!usableElsewhere(category, usage) && !(uses && keptElsewhereBy(uses, usage).length)) return 'DELETE';
  return category.archived ? 'NONE' : 'REMOVE_USAGE';
}

/**
 * Categories a usage unchecked on a category is given back to by its undo: it, then its sub-categories that had it
 * (archived ones too), parents before their children.
 * @param {readonly C[]} categories Every category.
 * @param {string} id Category unchecked.
 * @param {CategoryUsage} usage Usage.
 * @returns {string[]} Ids.
 */
export const usageUndoIds = <C extends UsageNode>(categories: readonly C[], id: string, usage: CategoryUsage): string[] => [id, ...descendantsLosing(categories, id, usage).map((child) => child.id)];

/**
 * Categories with a usage checked or unchecked on one, as shown at once: unchecked, on its sub-categories too (as the
 * database does).
 * @param {readonly C[]} categories Every category.
 * @param {{ id: string, usage: CategoryUsage, value: boolean }} change Category, usage, checked.
 * @returns {C[]} Categories.
 */
export function withUsage<C extends UsageNode>(categories: readonly C[], { id, usage, value }: { id: string; usage: CategoryUsage; value: boolean }): C[] {
  const touched = value ? new Set([id]) : subtreeOf(categories, id);
  return categories.map((category) => (touched.has(category.id) ? { ...category, [CATEGORY_USAGE_FIELDS[usage]]: value } : category));
}

/**
 * Categories with a usage given back to some (an undo), as shown at once.
 * @param {readonly C[]} categories Every category.
 * @param {{ usage: CategoryUsage, ids: readonly string[] }} change Usage, categories.
 * @returns {C[]} Categories.
 */
export function withUsageRestored<C extends UsageNode>(categories: readonly C[], { usage, ids }: { usage: CategoryUsage; ids: readonly string[] }): C[] {
  const touched = new Set(ids);
  return categories.map((category) => (touched.has(category.id) ? { ...category, [CATEGORY_USAGE_FIELDS[usage]]: true } : category));
}

/**
 * Update of a category whose parent changes only once what it loses is confirmed (`confirmMove`): declined, it throws
 * (`ActionDeclined`) and nothing is sent; the form puts the field back.
 * @param {(id: string, changes: V, saved: S) => Promise<unknown>} update Update.
 * @param {(id: string, parentId: string | null) => Promise<void>} confirmMove Announcement of what a move loses.
 * @returns {(id: string, changes: V, saved: S) => Promise<unknown>} Update confirming a move first.
 */
export const confirmingMove =
  <V extends { parentId?: string | null }, S>(update: (id: string, changes: V, saved: S) => Promise<unknown>, confirmMove: (id: string, parentId: string | null) => Promise<void>) =>
  async (id: string, changes: V, saved: S): Promise<unknown> => {
    if (changes.parentId !== undefined) await confirmMove(id, changes.parentId ?? null);
    return update(id, changes, saved);
  };

/**
 * Message of a creation in a feature that found a category of the same label at the same level, made usable for it.
 * @param {string} label Label of the category.
 * @param {CategoryUsage} usage Feature.
 * @returns {string} Message.
 */
export const existingMadeUsable = (label: string, usage: CategoryUsage): string => `« ${label} » existait déjà : elle est maintenant utilisable pour ${CATEGORY_USAGE_WORDS[usage].of}.`;

/**
 * Message of a creation in a feature given back a category already known (one of the same label at the same level,
 * made usable for it); null for a new one.
 * @param {readonly { id: string }[]} known Categories known before the creation.
 * @param {{ id: string, label: string }} created Category given back.
 * @param {CategoryUsage} usage Feature.
 * @returns {string | null} Message.
 */
export const createdMessage = (known: readonly { id: string }[], created: { id: string; label: string }, usage: CategoryUsage): string | null =>
  known.some((category) => category.id === created.id) ? existingMadeUsable(created.label, usage) : null;
