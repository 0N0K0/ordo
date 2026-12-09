import { SimpleGrid, type SimpleGridProps } from '@mantine/core';
import type { ReactNode } from 'react';
import { GridHandleContext } from './grid-handle';
import { SortableArea } from './sortable';
import { useSortableItem } from './use-sortable-item';

/** Card of a SortableGrid. */
export interface SortableGridItem {
  id: string;
  node: ReactNode;
  /** Takes the whole width of the grid. Optional. Default = false. */
  wide?: boolean;
}

/**
 * Card of the grid, moved by its handle (read by the card with useGridHandle).
 * @param {SortableGridItem} props Component props.
 * @returns {JSX.Element} Item.
 */
function SortableGridCell({ id, node, wide = false }: SortableGridItem) {
  const { ref, style, handle } = useSortableItem(id);
  return (
    <div ref={ref} style={{ gridColumn: wide ? '1 / -1' : undefined, minWidth: 0, ...style }}>
      <GridHandleContext.Provider value={handle}>{node}</GridHandleContext.Provider>
    </div>
  );
}

interface SortableGridProps {
  /** Cards, in their order. */
  items: SortableGridItem[];
  /** Columns at each breakpoint. */
  cols: SimpleGridProps['cols'];
  /** Moves a dropped card from its index to the index of the card it was dropped on. */
  onMove: (id: string, from: number, to: number) => void;
}

/**
 * Grid of cards reordered by drag and drop (pointer, or keyboard on the handle: space, arrows, space): each card shows
 * its DragHandle with the handle of useGridHandle (the home page, the charts of a dashboard).
 * @param {SortableGridProps} props Component props.
 * @returns {JSX.Element} Grid.
 */
export function SortableGrid({ items, cols, onMove }: SortableGridProps) {
  return (
    // eslint-disable-next-line no-restricted-syntax -- the grid itself.
    <SortableArea ids={items.map((item) => item.id)} layout="grid" onMove={onMove}>
      <SimpleGrid cols={cols} spacing="md">
        {items.map((item) => (
          <SortableGridCell key={item.id} {...item} />
        ))}
      </SimpleGrid>
    </SortableArea>
  );
}
