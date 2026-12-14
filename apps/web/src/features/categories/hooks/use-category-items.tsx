import { categorySchema, type CategoryUsage } from '@ordo/shared';
import { itemMutations, treeItemInput } from '../../../components/settings/settings-api';
import type { SettingsItemKind } from '../../../components/settings/SettingsItemForm';
import { CATEGORY_HOLDING_KEYS, useCategoryMutations, type Category } from '../api';

/**
 * Categories of a feature, for their settings list and their form (a creation from a select too): label, color (the one
 * of its parent when left empty, unless required), image and parent; a category created there is usable for the
 * feature.
 * @param {CategoryUsage} usage Feature.
 * @param {{ colorRequired?: boolean }} [options] A color is required (the features whose categories always had one). Optional. Default = not required.
 * @returns {SettingsItemKind<Category>} List and form.
 */
export function useCategoryItems(usage: CategoryUsage, { colorRequired = false }: { colorRequired?: boolean } = {}): SettingsItemKind<Category> {
  const { create, update } = useCategoryMutations(usage);
  return {
    kind: 'CATEGORY',
    shownIn: CATEGORY_HOLDING_KEYS,
    colorRequired,
    schema: categorySchema,
    ...itemMutations({ create, update }, treeItemInput),
  };
}
