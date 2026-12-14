import { PAGES } from '../../../app/pages';
import { usePageTab } from '../../../components/tabs/use-page-tab';
import { countBy } from '@ordo/shared';
import { Stack } from '@mantine/core';
import { ArchiveIcon, BasketIcon, ClockCounterClockwiseIcon } from '@phosphor-icons/react';
import { PageHeader } from '../../../components/page/PageHeader';
import { PageTabs } from '../../../components/tabs/PageTabs';
import { PageSettings } from '../../../components/page/PageSettings';
import { useStockRows } from '../hooks/use-stock-rows';
import { MovementsTable } from '../components/MovementsTable';
import { StockLocations } from '../components/StockLocations';
import { StockTable } from '../components/StockTable';
import { useMovementColumns, useStockColumns } from '../hooks/use-stock-columns';
import { ColumnDefaults } from '../../../components/data-table/views/ColumnDefaults';
import { ShoppingCategories } from '../../shopping/components/ShoppingCategories';
import { ShoppingUnits } from '../../shopping/components/ShoppingUnits';
import { ShoppingProducts } from '../../shopping/components/ShoppingProducts';
import { ProductColumnDefaults } from '../../shopping/components/ShoppingSettings';

/**
 * Settings of the inventory: the places (a tree), then the categories and the units of the products (those of the
 * shopping, also in the shopping settings), then the columns of new views of its tables (the products' also in the
 * shopping settings).
 * @returns {JSX.Element} Settings, in the sidebar.
 */
function StockSettings() {
  const { rows } = useStockRows();
  const usage = countBy(rows, (row) => row.locationId);
  const stockColumns = useStockColumns();
  const movementColumns = useMovementColumns();
  return (
    <PageSettings title="Paramètres de l’inventaire">
      <Stack gap="md">
        <StockLocations usage={usage} />
        <ShoppingCategories />
        <ShoppingUnits />
        {/* Last: the columns of new views (long lists). */}
        <ColumnDefaults tableKey="stock" columns={stockColumns} label="Stock" />
        <ProductColumnDefaults />
        <ColumnDefaults tableKey="stock-movements" columns={movementColumns} label="Mouvements" />
        <ColumnDefaults tableKey="stock-item-movements" columns={movementColumns} label="Historique d’un produit" />
      </Stack>
    </PageSettings>
  );
}

/** Tabs of the inventory page, the first one by default. */
const STOCK_TABS = ['products', 'stock', 'movements'] as const;

/**
 * Inventory page: the products of the workspace (where what is missing is marked; the tab by default), the stock (a
 * row per lot), the history of the movements, and its settings (the places, the categories and the units).
 * @returns {JSX.Element} Page.
 */
export function StockPage() {
  const [tab, setTab] = usePageTab(STOCK_TABS);
  return (
    <Stack gap="lg">
      <PageHeader title={PAGES.stock.label} />
      <PageTabs value={tab} onChange={(value) => setTab(value, {}, { only: true })} keepMounted={false}>
        <PageTabs.List>
          <PageTabs.Tab value="products" leftSection={<BasketIcon aria-hidden />}>
            Produits
          </PageTabs.Tab>
          <PageTabs.Tab value="stock" leftSection={<ArchiveIcon aria-hidden />}>
            Stock
          </PageTabs.Tab>
          <PageTabs.Tab value="movements" leftSection={<ClockCounterClockwiseIcon aria-hidden />}>
            Mouvements
          </PageTabs.Tab>
        </PageTabs.List>
        <PageTabs.Panel value="products">
          <ShoppingProducts />
        </PageTabs.Panel>
        <PageTabs.Panel value="stock">
          <StockTable />
        </PageTabs.Panel>
        <PageTabs.Panel value="movements">
          <MovementsTable />
        </PageTabs.Panel>
      </PageTabs>
      <StockSettings />
    </Stack>
  );
}
