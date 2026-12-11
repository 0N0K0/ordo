import { PAGES } from '../../../app/pages';
import { usePageTab } from '../../../components/tabs/use-page-tab';
import { PageHeader } from '../../../components/page/PageHeader';
import { Stack } from '@mantine/core';
import { ListChecksIcon, TruckIcon } from '@phosphor-icons/react';
import { PageTabs } from '../../../components/tabs/PageTabs';
import { ShoppingPageSettings } from '../components/ShoppingSettings';
import { ShoppingListsPanel } from '../components/ShoppingListsPanel';
import { OrdersTable } from '../components/OrdersTable';

/** Tabs of the shopping page. */
const SHOPPING_TABS = ['lists', 'orders'] as const;

/** Former tabs of the shopping page: the products, on the inventory page. */
const SHOPPING_MOVED_TABS = { products: { path: PAGES.stock.path, tab: 'products' } };

/**
 * Shopping page (consumables in a professional workspace): the shopping lists, and every order (of a list or not);
 * the settings hold the categories (a tree), the stores, the units and the storage modes. The products are on the
 * inventory page.
 * @returns {JSX.Element} Page.
 */
export function ShoppingPage() {
  const [tab, setTab] = usePageTab(SHOPPING_TABS, SHOPPING_TABS[0], SHOPPING_MOVED_TABS);

  return (
    <Stack gap="lg">
      <PageHeader title={PAGES.shopping.label} />
      <ShoppingPageSettings />
      <PageTabs value={tab} onChange={(value) => setTab(value)} keepMounted={false}>
        <PageTabs.List>
          <PageTabs.Tab value="lists" leftSection={<ListChecksIcon aria-hidden />}>
            Listes d’achats
          </PageTabs.Tab>
          <PageTabs.Tab value="orders" leftSection={<TruckIcon aria-hidden />}>
            Commandes
          </PageTabs.Tab>
        </PageTabs.List>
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
