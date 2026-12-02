import type { LinkedDocumentIds } from '@ordo/shared';
import type { PreviewLine } from '../../../components/dialogs/item-preview';
import { DocumentBadges } from '../../documents/components/DocumentBadges';
import { useLinkedDocuments } from '../../documents/hooks/use-linked-documents';
import { useSheetLinks, type SheetOwner } from '../../sheets/api';
import { SheetLinksList } from '../../sheets/components/SheetLinksList';
import { useShoppingLists } from '../../shopping/api';
import { ShoppingListLinks } from '../../shopping/components/ShoppingListLinks';
import { taskShoppingLists } from '../../shopping/lib/shopping-format';

/**
 * Lines of the « Ressources » of an item in its read preview that reading components draw, each only when it has
 * something: « Documents » (their badges, opened in a click), « Fiches » (links to the sheets), « Achats » (a task: its
 * shopping lists, links with their progress and total).
 * @param {{ documents: LinkedDocumentIds, sheets: SheetOwner, taskId?: string }} item Its documents, the owner of its sheets, and the task of its shopping lists (a task only). Optional `taskId`.
 * @returns {PreviewLine[]} Lines.
 */
export function usePreviewResources({ documents: value, sheets: owner, taskId }: { documents: LinkedDocumentIds; sheets: SheetOwner; taskId?: string }): PreviewLine[] {
  const { documents } = useLinkedDocuments(value);
  const { data: sheetLinks } = useSheetLinks(owner);
  const { data: lists } = useShoppingLists();
  const shopping = taskId ? taskShoppingLists(lists ?? [], taskId) : [];
  return [
    ...(documents.length ? [{ label: 'Documents', values: [], content: <DocumentBadges documents={documents} /> }] : []),
    ...(sheetLinks?.length ? [{ label: 'Fiches', values: [], content: <SheetLinksList links={sheetLinks} /> }] : []),
    ...(shopping.length ? [{ label: 'Achats', values: [], content: <ShoppingListLinks lists={shopping} /> }] : []),
  ];
}
