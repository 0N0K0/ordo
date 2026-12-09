import { PAGES } from '../../../app/pages';
import { usePageTab } from '../../../components/tabs/use-page-tab';
import { PageHeader } from '../../../components/page/PageHeader';
import { Stack } from '@mantine/core';
import { BasketIcon, ListChecksIcon } from '@phosphor-icons/react';
import { PageTabs } from '../../../components/tabs/PageTabs';
import { BaseLists } from '../components/BaseLists';
import { ShoppingPageSettings } from '../components/ShoppingSettings';
import { ListsPanel } from '../components/ListsPanel';

/** Tabs of the shopping page. */
const SHOPPING_TABS = ['base', 'lists'] as const;

/**
 * Shopping page (consumables in a professional workspace): the base lists ("références"), where what is missing is
 * marked, and the lists made from them; the settings hold the categories (a tree) and the stores.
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
          <PageTabs.Tab value="base" leftSection={<BasketIcon aria-hidden />}>
            Références
          </PageTabs.Tab>
          <PageTabs.Tab value="lists" leftSection={<ListChecksIcon aria-hidden />}>
            Listes
          </PageTabs.Tab>
        </PageTabs.List>
        <PageTabs.Panel value="base">
          <BaseLists />
        </PageTabs.Panel>
        <PageTabs.Panel value="lists">
          <ListsPanel />
        </PageTabs.Panel>
      </PageTabs>
    </Stack>
  );
}
