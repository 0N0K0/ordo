import { Badge } from '@mantine/core';
import { WarningIcon } from '@phosphor-icons/react';
import * as fmt from '../../../lib/format';
import { EXPIRY_STATES, expiryStatus, type ExpiryStatus } from '../lib/stock-format';


/** Names of the statuses, read after the date (its accessible name). */
const STATUS_NAMES: Record<ExpiryStatus, string> = { EXPIRED: 'Périmé', SOON: 'Bientôt périmé', LATER: 'À consommer avant' };

/**
 * Date of expiry of a lot in a badge, in the colour of how close it is (`expiryStatus`, colours of `EXPIRY_STATES`): red once past, orange with a
 * warning sign within `EXPIRY_SOON_DAYS` days, gray later; its status in its title and accessible name.
 * @param {{ date: string, today: string }} props Date (YYYY-MM-DD) and today.
 * @returns {JSX.Element} Badge.
 */
export function ExpiryBadge({ date, today }: { date: string; today: string }) {
  const status = expiryStatus(date, today);
  const label = `${STATUS_NAMES[status]} : ${fmt.day(date)}`;
  return (
    <Badge size="sm" variant="light" color={EXPIRY_STATES.find((state) => state.id === status)?.color} leftSection={status !== 'LATER' ? <WarningIcon aria-hidden /> : undefined} title={label} aria-label={label}>
      {fmt.day(date)}
    </Badge>
  );
}
