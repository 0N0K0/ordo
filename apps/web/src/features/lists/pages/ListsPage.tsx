import { PAGES } from '../../../app/pages';
import { Stack } from '@mantine/core';
import { PageHeader } from '../../../components/page/PageHeader';
import { ListsPageSettings } from '../components/ListsSettings';
import { ListsTable } from '../components/ListsTable';

/**
 * Lists page: every list (a recipe, the content of a suitcase…), and their settings.
 * @returns {JSX.Element} Page.
 */
export function ListsPage() {
  return (
    <Stack gap="lg">
      <PageHeader title={PAGES.lists.label} />
      <ListsTable />
      <ListsPageSettings />
    </Stack>
  );
}
