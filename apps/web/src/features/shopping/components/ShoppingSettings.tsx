import { Stack } from '@mantine/core';
import { countBy } from '@ordo/shared';
import { useStorageItems, useStoreItems } from '../hooks/use-settings-items';
import { SettingsList } from '../../../components/settings/SettingsList';
import { PageSettings } from '../../../components/page/PageSettings';
import { useActiveWorkspace } from '../../workspaces/api';
import { useShoppingData, useShoppingLists, type ShoppingProduct } from '../api';
import { ShoppingCategories } from './ShoppingCategories';
import { ShoppingUnits } from './ShoppingUnits';
import { ColumnDefaults } from '../../../components/data-table/views/ColumnDefaults';
import { useProductColumns, useShoppingItemColumns, useShoppingListColumns } from '../hooks/use-shopping-columns';

/** No product: the columns without their comments counted. */
const NO_PRODUCTS: readonly ShoppingProduct[] = [];

/**
 * Columns of new views of the products table (« Produits », on the inventory page): in the shopping settings and in
 * those of the inventory.
 * @returns {JSX.Element} Setting.
 */
export function ProductColumnDefaults() {
  const columns = useProductColumns(NO_PRODUCTS);
  return <ColumnDefaults tableKey="shopping-products" columns={columns} label="Produits" />;
}

/**
 * Settings of the shopping: the categories (a tree), the stores, the units and the storage modes, then the columns of
 * new views of its tables (products, lists, a list). In the settings of
 * the shopping pages and in the shopping tab of a project (the categories and the units also in those of the lists
 * and of the stock).
 * @returns {JSX.Element} Settings.
 */
export function ShoppingSettings() {
  const { perso } = useActiveWorkspace();
  const { data } = useShoppingData();
  const { data: lists } = useShoppingLists();
  const stores = useStoreItems();
  const storages = useStorageItems();
  const rows = [...(data?.shoppingProducts ?? []), ...(lists ?? []).flatMap((list) => list.items)];
  const listColumns = useShoppingListColumns(lists);
  const itemColumns = useShoppingItemColumns(undefined);
  return (
    <Stack gap="md">
      <ShoppingCategories />
      <SettingsList
        {...stores}
        title="Magasins"
        description={perso ? 'Où vous achetez les produits.' : 'Magasins et fournisseurs des produits.'}
        noun="le magasin"
        usageNoun={{ one: 'du produit', many: 'produits' }}
        items={data?.shoppingStores ?? []}
        usage={countBy(rows, (row) => row.storeId)}
      />
      <ShoppingUnits />
      <SettingsList
        {...storages}
        title="Modes de conservation"
        description="Comment se conservent les produits périssables : frais, congélation, à l’abri de la lumière…"
        noun="le mode de conservation"
        usageNoun={{ one: 'du produit', many: 'produits' }}
        items={data?.shoppingStorages ?? []}
        usage={countBy(rows, (row) => row.storageId)}
      />
      {/* Last: the columns of new views (long lists). */}
      <ProductColumnDefaults />
      <ColumnDefaults tableKey="shopping-lists" columns={listColumns} label="Listes d’achats" />
      <ColumnDefaults tableKey="shopping-list" columns={itemColumns} label="Une liste d’achats" />
    </Stack>
  );
}

/**
 * Settings of the shopping pages (the page of the lists and the page of a list), in the settings sidebar.
 * @returns {JSX.Element} Settings, in the sidebar.
 */
export function ShoppingPageSettings() {
  return (
    <PageSettings title="Paramètres des achats">
      <ShoppingSettings />
    </PageSettings>
  );
}
