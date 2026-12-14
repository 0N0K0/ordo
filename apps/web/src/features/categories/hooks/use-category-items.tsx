import { categorySchema, type CategoryUsage } from '@ordo/shared';
import { itemMutations, treeItemInput } from '../../../components/settings/settings-api';
import type { SettingsItemKind } from '../../../components/settings/SettingsItemForm';
import { CATEGORY_HOLDING_KEYS, useCategoryMutations, type Category } from '../api';
import { useCategoryUsageChanges } from './use-category-usage-changes';
import { confirmingMove } from '../lib/categories';

/**
 * List and form of the categories of a feature (or of every one: the page « Catégories ») from its mutations
 * (`useCategoryMutations`): label, color (the one of its parent when left empty, unless required), image and parent;
 * put under another parent in the form, what it loses is announced first (`confirmMove`; declined, the field goes back).
 * @param {Pick<ReturnType<typeof useCategoryMutations>, 'create' | 'update'>} mutations Mutations.
 * @param {(id: string, parentId: string | null) => Promise<void>} confirmMove Announcement of what a move loses (`useCategoryUsageChanges`).
 * @param {{ colorRequired?: boolean }} [options] A color is required. Optional. Default = not required.
 * @returns {SettingsItemKind<Category>} List and form.
 */
export function categoryItemsKind(
  { create, update }: Pick<ReturnType<typeof useCategoryMutations>, 'create' | 'update'>,
  confirmMove: (id: string, parentId: string | null) => Promise<void>,
  { colorRequired = false }: { colorRequired?: boolean } = {},
): SettingsItemKind<Category> {
  const items = itemMutations({ create, update }, treeItemInput);
  return {
    kind: 'CATEGORY',
    shownIn: CATEGORY_HOLDING_KEYS,
    colorRequired,
    schema: categorySchema,
    ...items,
    update: confirmingMove(items.update, confirmMove),
  };
}

/**
 * Categories of a feature, for their settings list and their form (a creation from a select too): `categoryItemsKind`
 * on the mutations of the feature; a category created there is usable for it.
 * @param {CategoryUsage} [usage] Feature. Optional. Default = none (the page « Catégories »).
 * @param {{ colorRequired?: boolean }} [options] A color is required (the features whose categories always had one). Optional. Default = not required.
 * @returns {SettingsItemKind<Category>} List and form.
 */
export function useCategoryItems(usage?: CategoryUsage, options: { colorRequired?: boolean } = {}): SettingsItemKind<Category> {
  const mutations = useCategoryMutations(usage);
  const { confirmMove } = useCategoryUsageChanges(mutations);
  return categoryItemsKind(mutations, confirmMove, options);
}
