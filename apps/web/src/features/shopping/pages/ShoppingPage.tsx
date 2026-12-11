import { PAGES } from '../../../app/pages';
import { usePageTab } from '../../../components/tabs/use-page-tab';
import { PageHeader } from '../../../components/page/PageHeader';
import { Stack } from '@mantine/core';
import { BasketIcon, ListChecksIcon, TruckIcon } from '@phosphor-icons/react';
import { PageTabs } from '../../../components/tabs/PageTabs';
import { ShoppingProducts } from '../components/ShoppingProducts';
import { ShoppingPageSettings } from '../components/ShoppingSettings';
import { ShoppingListsPanel } from '../components/ShoppingListsPanel';
import { OrdersTable } from '../components/OrdersTable';

/** Tabs of the shopping page. */
const SHOPPING_TABS = ['products', 'lists', 'orders'] as const;

/**
 * Shopping page (consumables in a professional workspace): the products, where what is missing is
 * marked, the lists made from them, and every order (of a list or not); the settings hold the categories (a tree), the stores, the units and the
 * storage modes.
 * @returns {JSX.Element} Page.
 */
export function ShoppingPage() {
  const [tab, setTab] = usePageTab(SHOPPING_TABS);

  return (
    <Stack gap="lg">
      <PageHeader title={PAGES.shopping.label} />
      <ShoppingPageSettings />
      <PageTabs value={tab} onChange={(value) => setTab(value)} keepMounted={false}>
        <PageTabs.List>
          <PageTabs.Tab value="products" leftSection={<BasketIcon aria-hidden />}>
            Produits
          </PageTabs.Tab>
          <PageTabs.Tab value="lists" leftSection={<ListChecksIcon aria-hidden />}>
            Listes d’achats
          </PageTabs.Tab>
          <PageTabs.Tab value="orders" leftSection={<TruckIcon aria-hidden />}>
            Commandes
          </PageTabs.Tab>
        </PageTabs.List>
        <PageTabs.Panel value="products">
          <ShoppingProducts />
        </PageTabs.Panel>
        <PageTabs.Panel value="lists">
          <ShoppingListsPanel />
        </PageTabs.Panel>
        <PageTabs.Panel value="orders">
          <OrdersTable />
        </PageTabs.Panel>
      </PageTabs>
    </Stack>
  );
}
