import { HourglassMediumIcon } from '@phosphor-icons/react';
import { STOCK_LOTS_PATH } from '../../../app/pages';
import { CardList, CardRow } from '../../../components/cards/CardList';
import { SummaryCard } from '../../../components/cards/SummaryCard';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { categoryPaths } from '../../../components/tree/category-tree';
import { useToday } from '../../../hooks/use-now';
import * as fmt from '../../../lib/format';
import { useExpiringLots, useStockLocations } from '../api';
import { EXPIRY_SOON_DAYS, expiringLots } from '../lib/stock-format';
import { ExpiryBadge } from './ExpiryBadge';

/** Titles of the groups of the card: the expired first, then the soon expired. */
const GROUP_TITLES: Record<string, string> = { EXPIRED: 'Périmés', SOON: 'Bientôt périmés' };

/**
 * Card « Bientôt périmés »: the lots of the stock past their date (« Périmés », first) or within `EXPIRY_SOON_DAYS`
 * days of it (« Bientôt périmés »), each by date, of the products not archived, read by the server alone
 * (`useExpiringLots`, not the lines of the stock): the product, its place and the quantity of the lot, its date in a
 * badge (red, orange); a row and its link open the tab « Stock » of the inventory. Skeleton while loading, « Chargement impossible. » when they could not
 * be read, an empty state without such lot. `hideEmpty`: nothing at all while loading, unreadable or without such lot
 * (beside other content: « Ma journée »).
 * @param {{ hideEmpty?: boolean }} props Whether the card is left out without lot to show. Optional. Default = false.
 * @returns {JSX.Element | null} Card.
 */
export function ExpiringLotsCard({ hideEmpty = false }: { hideEmpty?: boolean }) {
  const { data, isPending, isError } = useExpiringLots();
  const { data: locations } = useStockLocations();
  const today = useToday();
  const lots = expiringLots(data ?? [], today);
  if (hideEmpty && (isPending || isError || !lots.length)) return null;
  const places = categoryPaths(locations ?? []);
  return (
    <SummaryCard title="Bientôt périmés" icon={<HourglassMediumIcon aria-hidden />} to={STOCK_LOTS_PATH} linkLabel="Inventaire" loading={isPending} failed={isError}>
      {lots.length === 0 ? (
        <EmptyState compact icon={<HourglassMediumIcon aria-hidden />} message={`Rien de périmé, ni rien qui périme dans les ${EXPIRY_SOON_DAYS} jours.`} />
      ) : (
        <CardList
          items={lots}
          group={{ key: (item) => item.status, title: (key) => GROUP_TITLES[key] }}
          render={({ lot, date }) => (
            <CardRow
              key={lot.id}
              to={STOCK_LOTS_PATH}
              label={lot.product.label}
              subtitle={[lot.locationId ? places.get(lot.locationId) : 'Sans emplacement', fmt.quantity({ quantity: lot.quantity, unit: lot.product.unit })].filter(Boolean).join(' · ')}
              value={<ExpiryBadge date={date} today={today} />}
            />
          )}
        />
      )}
    </SummaryCard>
  );
}
