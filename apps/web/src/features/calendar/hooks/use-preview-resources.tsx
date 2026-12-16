import type { LinkedDocumentIds } from '@ordo/shared';
import type { PreviewLine } from '../../../components/dialogs/item-preview';
import { DocumentBadges } from '../../documents/components/DocumentBadges';
import { useLinkedDocuments } from '../../documents/hooks/use-linked-documents';
import { useListLinks, type ListOwner } from '../../lists/api';
import { ListLinksList } from '../../lists/components/ListLinksList';
import { useShoppingLists } from '../../shopping/api';
import { ShoppingListLinks } from '../../shopping/components/ShoppingListLinks';
import { occurrenceShoppingLists, taskShoppingLists } from '../../shopping/lib/shopping-format';

/**
 * Lines of the « Ressources » of an item in its read preview that reading components draw, each only when it has
 * something: « Documents » (their badges, opened in a click), « Listes » (links to the lists), « Achats » (a task, or an
 * occurrence of a routine: its shopping lists, links with their progress and total).
 * @param {{ documents: LinkedDocumentIds, lists: ListOwner, taskId?: string, routineOccurrence?: { routineId: string, date: string } }} item Its documents, the owner of its lists, and the task or the occurrence of a routine of its shopping lists. Optional `taskId`, `routineOccurrence`.
 * @returns {PreviewLine[]} Lines.
 */
export function usePreviewResources({
  documents: value,
  lists: owner,
  taskId,
  routineOccurrence,
}: {
  documents: LinkedDocumentIds;
  lists: ListOwner;
  taskId?: string;
  routineOccurrence?: { routineId: string; date: string };
}): PreviewLine[] {
  const { documents } = useLinkedDocuments(value);
  const { data: listLinks } = useListLinks(owner);
  const { data: shoppingLists } = useShoppingLists();
  const shopping = taskId ? taskShoppingLists(shoppingLists ?? [], taskId) : routineOccurrence ? occurrenceShoppingLists(shoppingLists ?? [], routineOccurrence) : [];
  return [
    ...(documents.length ? [{ label: 'Documents', values: [], content: <DocumentBadges documents={documents} /> }] : []),
    ...(listLinks?.length ? [{ label: 'Listes', values: [], content: <ListLinksList links={listLinks} /> }] : []),
    ...(shopping.length ? [{ label: 'Achats', values: [], content: <ShoppingListLinks shoppingLists={shopping} /> }] : []),
  ];
}
