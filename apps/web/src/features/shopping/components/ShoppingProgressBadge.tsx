import { ProgressBadge } from '../../../components/feedback/ProgressBadge';
import { countOf } from '../../../lib/text';
import { type ProgressItem, shoppingProgress } from '../lib/shopping-format';

/**
 * Progress of a shopping list in a badge (`ProgressBadge`), the same in its table and on its task: « 3/5 », grey until
 * all its required items are bought, then green (the optional items and those covered by the stock apart: `shoppingProgress`).
 * @param {{ items: readonly ProgressItem[] }} props Component props: items of the list.
 * @returns {JSX.Element | null} Badge.
 */
export function ShoppingProgressBadge({ items }: { items: readonly ProgressItem[] }) {
  const { bought, total } = shoppingProgress(items);
  return <ProgressBadge done={bought} total={total} color="gray" withEmpty label={`${countOf(bought, 'achetée', 'achetées')} sur ${countOf(total, 'requise')}`} />;
}
