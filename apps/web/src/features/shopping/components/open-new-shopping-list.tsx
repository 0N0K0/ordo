import { openFormPanel } from '../../../components/panels/panels';
import { NewShoppingListForm } from './NewShoppingListForm';

/**
 * Opens the form of a new list.
 * @param {{ missing?: boolean, listIds?: string[], taskIds?: string[], projectId?: string | null }} [options] Whether it takes the missing products at first (default: no), lists it is made of, tasks, project it is put in at first. Optional.
 * @returns {void}
 */
export function openNewShoppingList({ missing = false, listIds = [], taskIds = [], projectId = null }: { missing?: boolean; listIds?: string[]; taskIds?: string[]; projectId?: string | null } = {}): void {
  openFormPanel('Nouvelle liste d’achats', (close) => <NewShoppingListForm missing={missing} listIds={listIds} taskIds={taskIds} projectId={projectId} onDone={close} />, { panelId: 'new-shopping-list' });
}
