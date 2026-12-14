import { labelFormSchema, shoppingUnitSchema } from '@ordo/shared';
import { listMutations } from '../../../components/settings/settings-api';
import type { SettingsItemKind } from '../../../components/settings/SettingsItemForm';
import { shoppingKey, useShoppingMutations, type ShoppingStorage, type ShoppingStore, type ShoppingUnit } from '../api';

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

