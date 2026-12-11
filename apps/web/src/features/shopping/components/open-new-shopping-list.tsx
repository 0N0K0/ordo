import { openFormPanel } from '../../../components/panels/panels';
import { NewShoppingListForm } from './NewShoppingListForm';

/**
 * Opens the form of a new list.
 * @param {{ missing?: boolean, listIds?: string[], taskIds?: string[], projectIds?: ReadonlySet<string> }} [options] Whether it takes the missing products at first (default: no), lists it is made of, tasks, projects it is made for (one of their tasks asked). Optional.
 * @returns {void}
 */
export function openNewShoppingList({ missing = false, listIds = [], taskIds = [], projectIds }: { missing?: boolean; listIds?: string[]; taskIds?: string[]; projectIds?: ReadonlySet<string> } = {}): void {
  openFormPanel('Nouvelle liste d’achats', (close) => <NewShoppingListForm missing={missing} listIds={listIds} taskIds={taskIds} projectIds={projectIds} onDone={close} />, { panelId: 'new-shopping-list' });
}
