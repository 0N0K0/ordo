import { createContext, useContext } from 'react';
import type { SortableHandle } from './use-sortable-item';

/** Drag handle of the card being sorted in a SortableGrid (what its DragHandle takes), null outside one. */
export const GridHandleContext = createContext<SortableHandle | null>(null);

/**
 * Drag handle of the card of a SortableGrid this component is in (its DragHandle takes it), null outside one.
 * @returns {SortableHandle | null} Handle.
 */
export const useGridHandle = (): SortableHandle | null => useContext(GridHandleContext);
