import { openFormPanel } from '../../../components/panels/panels';
import { NewListForm } from './NewListForm';

/**
 * Opens the form of a new list.
 * @param {{ missing?: boolean, sheetIds?: string[], taskIds?: string[], projectIds?: ReadonlySet<string> }} [options] Whether it takes the missing products at first (default: no), sheets it is made of, tasks, projects it is made for (one of their tasks asked). Optional.
 * @returns {void}
 */
export function openNewList({ missing = false, sheetIds = [], taskIds = [], projectIds }: { missing?: boolean; sheetIds?: string[]; taskIds?: string[]; projectIds?: ReadonlySet<string> } = {}): void {
  openFormPanel('Nouvelle liste d’achats', (close) => <NewListForm missing={missing} sheetIds={sheetIds} taskIds={taskIds} projectIds={projectIds} onDone={close} />, { panelId: 'new-shopping-list' });
}
