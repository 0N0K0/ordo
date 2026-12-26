import { Anchor } from '@mantine/core';
import { Link } from 'react-router';
import { monthText } from '../../../components/data-table/table/month-column';
import { cardPeriodSearch } from '../lib/cards';

/**
 * Label of the debit of a card (a computed line, read only, of the forecast and of the movements), as a link to its
 * period in the tab of the cards: the card and the month of debit filtered there.
 * @param {{ cardId: string, month: string, label: string, accountId: string | null }} props Card, month of debit (YYYY-MM), label of the debit, account chosen on the page (kept).
 * @returns {JSX.Element} Link.
 */
export function CardDebitLink({ cardId, month, label, accountId }: { cardId: string; month: string; label: string; accountId: string | null }) {
  return (
    <Anchor component={Link} to={{ search: cardPeriodSearch(cardId, month, accountId) }} size="sm" truncate title={`Voir les mouvements de ${monthText(month)} sur la carte`}>
      {label} ({monthText(month).toLowerCase()})
    </Anchor>
  );
}
