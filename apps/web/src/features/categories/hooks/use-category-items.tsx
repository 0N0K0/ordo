import { categorySchema, type CategoryUsage } from '@ordo/shared';
import { itemMutations, treeItemInput } from '../../../components/settings/settings-api';
import type { SettingsItemKind } from '../../../components/settings/SettingsItemForm';
import { CATEGORY_HOLDING_KEYS, useCategoryMutations, type Category } from '../api';
import { useCategoryUsageChanges } from './use-category-usage-changes';

/**
 * Categories of a feature (or of every feature: the page « Catégories »), for their settings list and their form (a
 * creation from a select too): label, color (the one of its parent when left empty, unless required), image and parent;
 * a category created for a feature is usable for it; put under another parent in the form, what it loses is announced
 * first (`confirmMove`; declined, the field goes back).
 * @param {CategoryUsage} [usage] Feature. Optional. Default = none (the page « Catégories »).
 * @param {{ colorRequired?: boolean }} [options] A color is required (the features whose categories always had one). Optional. Default = not required.
 * @returns {SettingsItemKind<Category>} List and form.
 */
export function useCategoryItems(usage?: CategoryUsage, { colorRequired = false }: { colorRequired?: boolean } = {}): SettingsItemKind<Category> {
  const { create, update } = useCategoryMutations(usage);
  const { confirmMove } = useCategoryUsageChanges(usage);
  const items = itemMutations({ create, update }, treeItemInput);
  return {
    kind: 'CATEGORY',
    shownIn: CATEGORY_HOLDING_KEYS,
    colorRequired,
    schema: categorySchema,
    ...items,
    update: async (id, changes, saved) => {
      if (changes.parentId !== undefined) await confirmMove(id, changes.parentId ?? null);
      return items.update(id, changes, saved);
    },
  };
}
