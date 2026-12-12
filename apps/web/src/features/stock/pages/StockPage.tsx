import { PAGES } from '../../../app/pages';
import { usePageTab } from '../../../components/tabs/use-page-tab';
import { countBy } from '@ordo/shared';
import { Stack } from '@mantine/core';
import { ArchiveIcon, BasketIcon, ClockCounterClockwiseIcon, ListChecksIcon } from '@phosphor-icons/react';
import { PageHeader } from '../../../components/page/PageHeader';
import { DataTable } from '../../../components/data-table/table/DataTable';
import { useDataView } from '../../../components/data-table/views/use-data-view';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { PageTabs } from '../../../components/tabs/PageTabs';
import { PageSettings } from '../../../components/page/PageSettings';
import { useStockCounts } from '../api';
import { useStockRows } from '../hooks/use-stock-rows';
import { MovementsTable } from '../components/MovementsTable';
import { StockLocations } from '../components/StockLocations';
import { StockTable } from '../components/StockTable';
import { LOT_COLUMNS, useCountColumns, useCountFormColumns, useMovementColumns, useStockColumns } from '../hooks/use-stock-columns';
import { ColumnDefaults } from '../../../components/data-table/views/ColumnDefaults';
import { ShoppingCategories } from '../../shopping/components/ShoppingCategories';
import { ShoppingUnits } from '../../shopping/components/ShoppingUnits';
import { ShoppingProducts } from '../../shopping/components/ShoppingProducts';
import { ProductColumnDefaults } from '../../shopping/components/ShoppingSettings';

/**
 * Inventories recorded, latest first.
 * @returns {JSX.Element} Table.
 */
function CountsTable() {
  const { data: counts } = useStockCounts();
  const columns = useCountColumns();
  const view = useDataView({ tableKey: 'stock-counts', getKey: (count) => count.id, columns, rows: counts ?? [], title: 'Comptages' });
  return (
    <DataTable
      framed
      view={view}
      verticalSpacing="xs"
      empty={<EmptyState compact icon={<ListChecksIcon aria-hidden />} message="Aucun comptage : « Compter » depuis le stock." />}
      getKey={(count) => count.id}
      cells={() => ({})}
    />
  );
}

/** No count: the columns of an inventory being made, in the settings. */
const NO_COUNTS: ReadonlyMap<string, number> = new Map();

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
  const countColumns = useCountColumns();
  const countFormColumns = useCountFormColumns(NO_COUNTS);
  return (
    <PageSettings title="Paramètres de l’inventaire">
      <Stack gap="md">
        <StockLocations usage={usage} />
        <ShoppingCategories />
        <ShoppingUnits />
        {/* Last: the columns of new views (long lists). */}
        <ColumnDefaults tableKey="stock" columns={stockColumns} label="Stock" />
        <ProductColumnDefaults />
        <ColumnDefaults tableKey="stock-lots" columns={LOT_COLUMNS} label="Lots d’un produit" />
        <ColumnDefaults tableKey="stock-movements" columns={movementColumns} label="Mouvements" />
        <ColumnDefaults tableKey="stock-item-movements" columns={movementColumns} label="Historique d’un produit" />
        <ColumnDefaults tableKey="stock-counts" columns={countColumns} label="Comptages" />
        <ColumnDefaults tableKey="stock-count" columns={countFormColumns} label="Comptage" />
      </Stack>
    </PageSettings>
  );
}

/** Tabs of the inventory page. */
const STOCK_TABS = ['stock', 'products', 'movements', 'counts'] as const;

/**
 * Inventory page: the stock (each product at each place, and its lots), the products of the workspace (where what is
 * missing is marked), the history of the movements, the inventories made, and its settings (the places, the
 * categories and the units).
 * @returns {JSX.Element} Page.
 */
export function StockPage() {
  const [tab, setTab] = usePageTab(STOCK_TABS);
  return (
    <Stack gap="lg">
      <PageHeader title={PAGES.stock.label} />
      <PageTabs value={tab} onChange={(value) => setTab(value, {}, { only: true })} keepMounted={false}>
        <PageTabs.List>
          <PageTabs.Tab value="stock" leftSection={<ArchiveIcon aria-hidden />}>
            Stock
          </PageTabs.Tab>
          <PageTabs.Tab value="products" leftSection={<BasketIcon aria-hidden />}>
            Produits
          </PageTabs.Tab>
          <PageTabs.Tab value="movements" leftSection={<ClockCounterClockwiseIcon aria-hidden />}>
            Mouvements
          </PageTabs.Tab>
          <PageTabs.Tab value="counts" leftSection={<ListChecksIcon aria-hidden />}>
            Comptages
          </PageTabs.Tab>
        </PageTabs.List>
        <PageTabs.Panel value="stock">
          <StockTable />
        </PageTabs.Panel>
        <PageTabs.Panel value="products">
          <ShoppingProducts />
        </PageTabs.Panel>
        <PageTabs.Panel value="movements">
          <MovementsTable />
        </PageTabs.Panel>
        <PageTabs.Panel value="counts">
          <CountsTable />
        </PageTabs.Panel>
      </PageTabs>
      <StockSettings />
    </Stack>
  );
}
