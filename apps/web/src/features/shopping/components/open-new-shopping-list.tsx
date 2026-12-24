import { draftTitle } from '../../../lib/drafts';
import { openFormPanel } from '../../../components/panels/panels';
import { NewShoppingListForm } from './NewShoppingListForm';

/**
 * Opens the form of a new list.
 * @param {{ missing?: boolean, listIds?: string[], taskIds?: string[], projectId?: string | null, draft?: boolean }} [options] Whether it takes the missing products at first (default: no), lists it is made of, tasks, project it is put in at first, created as a draft (default: no). Optional.
 * @returns {void}
 */
export function openNewShoppingList({
  missing = false,
  listIds = [],
  taskIds = [],
  projectId = null,
  draft = false,
}: { missing?: boolean; listIds?: string[]; taskIds?: string[]; projectId?: string | null; draft?: boolean } = {}): void {
  openFormPanel(draftTitle('Nouvelle liste d’achats', draft), (close) => <NewShoppingListForm missing={missing} listIds={listIds} taskIds={taskIds} projectId={projectId} draft={draft} onDone={close} />, {
    panelId: 'new-shopping-list',
  });
}
