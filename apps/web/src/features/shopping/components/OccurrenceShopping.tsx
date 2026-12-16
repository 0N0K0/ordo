import { SubSection } from '../../../components/page/SubSection';
import { useShoppingLists } from '../api';
import { occurrenceShoppingLists } from '../lib/shopping-format';
import { ShoppingListLinks } from './ShoppingListLinks';

/**
 * Shopping lists made for an occurrence of a routine (chosen from the list, « Occurrences de routines »): links with
 * their progress and total; nothing when it has none.
 * @param {{ routineId: string, date: string }} props Routine and day that identifies the occurrence.
 * @returns {JSX.Element | null} Section.
 */
export function OccurrenceShopping({ routineId, date }: { routineId: string; date: string }) {
  const { data: lists } = useShoppingLists();
  const own = occurrenceShoppingLists(lists ?? [], { routineId, date });
  if (!own.length) return null;
  return (
    <SubSection title="Achats" gap="xs">
      <ShoppingListLinks shoppingLists={own} />
    </SubSection>
  );
}
