import { labelFormSchema, shoppingCategorySchema, shoppingUnitSchema } from '@ordo/shared';
import { listMutations, itemMutations } from '../../../components/settings/settings-api';
import type { SettingsItemKind } from '../../../components/settings/SettingsItemForm';
import { shoppingKey, useShoppingMutations, type ShoppingCategory, type ShoppingStorage, type ShoppingStore, type ShoppingUnit } from '../api';

/** Deletion of an item of a list, besides its form (the settings list deletes it). */
type WithRemove = { remove: (id: string) => Promise<unknown> };

/**
 * Stores, for their settings list and their form (a creation from a select too): name, color and image.
 * @returns {SettingsItemKind<ShoppingStore> & WithRemove} List and form, and the deletion.
 */
export function useStoreItems(): SettingsItemKind<ShoppingStore> & WithRemove {
  const { createStore, updateStore, deleteStore } = useShoppingMutations();
  return { kind: 'SHOPPING_STORE', shownIn: [shoppingKey], schema: labelFormSchema, ...listMutations({ create: createStore, update: updateStore, remove: deleteStore }, undefined) };
}

/**
 * Storage modes, for their settings list and their form (a creation from a select too): name, color and image.
 * @returns {SettingsItemKind<ShoppingStorage> & WithRemove} List and form, and the deletion.
 */
export function useStorageItems(): SettingsItemKind<ShoppingStorage> & WithRemove {
  const { createStorage, updateStorage, deleteStorage } = useShoppingMutations();
  return { kind: 'SHOPPING_STORAGE', shownIn: [shoppingKey], schema: labelFormSchema, ...listMutations({ create: createStorage, update: updateStorage, remove: deleteStorage }, undefined) };
}

/**
 * Units, for their settings list and their form (a creation from a select too): a label and an image, no color.
 * @returns {SettingsItemKind<ShoppingUnit> & WithRemove} List and form, and the deletion.
 */
export function useUnitItems(): SettingsItemKind<ShoppingUnit> & WithRemove {
  const { createUnit, updateUnit, deleteUnit } = useShoppingMutations();
  return {
    kind: 'SHOPPING_UNIT',
    shownIn: [shoppingKey],
    withColor: false,
    schema: shoppingUnitSchema,
    ...listMutations({ create: createUnit, update: updateUnit, remove: deleteUnit }, (values) => ({ label: values.label })),
  };
}

/**
 * Categories of the products, for their settings list and their form (a creation from a select too): label, color (the
 * one of its parent by default), image and parent.
 * @returns {SettingsItemKind<ShoppingCategory>} List and form.
 */
export function useShoppingCategoryItems(): SettingsItemKind<ShoppingCategory> {
  const { createCategory, updateCategory } = useShoppingMutations();
  /**
   * Input of a category from the form values.
   * @param {{ label: string, color: string, parentId: string | null }} values Values.
   * @returns {object} Input.
   */
  const input = (values: { label: string; color: string; parentId: string | null }) => ({ ...values, color: values.color || null });
  return {
    kind: 'SHOPPING_CATEGORY',
    shownIn: [shoppingKey],
    schema: shoppingCategorySchema,
    ...itemMutations({ create: createCategory, update: updateCategory }, input),
  };
}
