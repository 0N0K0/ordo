import { Stack } from '@mantine/core';
import type { ReactNode } from 'react';
import { PAGES } from '../../../app/pages';
import { DetailHeader } from '../../../components/page/DetailHeader';
import { PageHeader } from '../../../components/page/PageHeader';
import { ShoppingPageSettings } from './ShoppingSettings';

interface ShoppingDetailProps {
  /** Way back (to the lists, to the orders). */
  back: { to: string; label: string };
  /** Name of the element. */
  title: ReactNode;
  /** Badges after its name. Optional. */
  badges?: ReactNode;
  /** Line under its name. Optional. */
  subtitle?: ReactNode;
  /** Buttons on the right of its header (its menu). Optional. */
  actions?: ReactNode;
  /** Content of the page. */
  children: ReactNode;
}

/**
 * Page of an element of the shopping (a list, an order), the same for both: the settings of the shopping in the side
 * bar, the header « Achats » with the way back, the name of the element and what is under it, then its content.
 * @param {ShoppingDetailProps} props Component props.
 * @returns {JSX.Element} Page.
 */
export function ShoppingDetail({ back, title, badges, subtitle, actions, children }: ShoppingDetailProps) {
  return (
    <Stack gap="lg">
      <ShoppingPageSettings />
      <DetailHeader back={back} page={<PageHeader title={PAGES.shopping.label} />} title={title} badges={badges} subtitle={subtitle} actions={actions} />
      {children}
    </Stack>
  );
}
