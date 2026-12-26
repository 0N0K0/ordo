import { mapById } from '@ordo/shared';
import { arrayMove } from '@dnd-kit/sortable';

import { Box, Checkbox, Group, Select, Stack, Text } from '@mantine/core';
import type { ColumnLayout } from '@ordo/shared';

import { columnOrder, isHidden, shownColumns, withOrder, withVisibility, type DataColumn } from '../table/data-table';
import { isPinned, LABEL_COLUMN, PIN_LABELS, pinnedFirst, treeColumnId, withPinned } from '../table/column-pinning';
import { ArrowCounterClockwiseIcon, PushPinIcon } from '@phosphor-icons/react';
import { IconAction } from '../../actions/IconAction';
import { DragHandle } from '../../dnd/DragHandle';
import { useSortableItem } from '../../dnd/use-sortable-item';
import { SortableArea } from '../../dnd/sortable';
import { ActionButton } from '../../actions/ActionButton';

/** Column of the panel. */
interface ColumnsListItem {
  id: string;
  label: string;
  /** Always shown. Optional. */
  locked?: boolean;
  visible: boolean;
  /** Pinned on the left. */
  pinned: boolean;
}

/**
 * Column of the panel: moved by its handle, shown or hidden by its box, pinned or no longer by its pin (filled: pinned).
 * @param {{ item: ColumnsListItem, onToggle: (visible: boolean) => void, onPin: () => void }} props Component props.
 * @returns {JSX.Element} Item.
 */
function ColumnItem({ item, onToggle, onPin }: { item: ColumnsListItem; onToggle: (visible: boolean) => void; onPin: () => void }) {
  const { ref, style, handle } = useSortableItem(item.id);
  return (
    <Group ref={ref} gap="xs" wrap="nowrap" style={style}>
      <DragHandle item={item.label} size="sm" {...handle} />
      <Checkbox size="xs" label={item.label} checked={item.visible} disabled={item.locked} onChange={(event) => onToggle(event.currentTarget.checked)} style={{ flex: 1, minWidth: 0 }} />
      <IconAction label={item.pinned ? PIN_LABELS.unpin : PIN_LABELS.pin} item={item.label} size="sm" variant={item.pinned ? 'light' : 'subtle'} onClick={onPin}>
        <PushPinIcon aria-hidden weight={item.pinned ? 'fill' : 'regular'} />
      </IconAction>
    </Group>
  );
}

interface ColumnsListProps {
  /** Every column, in its order. */
  items: readonly ColumnsListItem[];
  onReorder: (ids: string[]) => void;
  onToggle: (id: string, visible: boolean) => void;
  /** Pins a column, or no longer. */
  onPin: (id: string) => void;
  /** Back to the default columns. Optional. */
  onReset?: () => void;
  /** Those columns are not known yet: the button is disabled. Optional. Default = false. */
  resetDisabled?: boolean;
  /** Tip about the headers. Optional. Default = true. */
  withHint?: boolean;
  /** Height the list of columns takes at most, scrolling beyond (a long list in a settings panel). Optional. Default = none. */
  maxHeight?: number;
}

/**
 * Columns of every table (tasks too): shown or hidden by their box, moved by drag and drop (or the keyboard on their
 * handle), pinned on the left by their pin, back to the default ones.
 * @param {ColumnsListProps} props Component props.
 * @returns {JSX.Element} Panel.
 */
function ColumnsList({ items, onReorder, onToggle, onPin, onReset, resetDisabled = false, withHint = true, maxHeight }: ColumnsListProps) {
  const ids = items.map((item) => item.id);

  return (
    <Stack gap="xs">
      {/* Pointer, or keyboard on the handles (space, arrows, space). */}
      <Box mah={maxHeight} style={maxHeight ? { overflowY: 'auto' } : undefined}>
        <SortableArea ids={ids} layout="list" onMove={(_id, from, to) => onReorder(arrayMove(ids, from, to))}>
          <Stack gap={4}>
            {items.map((item) => (
              <ColumnItem key={item.id} item={item} onToggle={(visible) => onToggle(item.id, visible)} onPin={() => onPin(item.id)} />
            ))}
          </Stack>
        </SortableArea>
      </Box>
      {onReset && (
        <ActionButton priority="tertiary" icon={<ArrowCounterClockwiseIcon aria-hidden />} disabled={resetDisabled} onClick={onReset}>
          Colonnes par défaut
        </ActionButton>
      )}
      {withHint && (
        <Text size="xs" c="dimmed">
          Astuce : cliquez sur un en-tête pour trier, Maj + clic pour ajouter un niveau ; glissez un en-tête pour le déplacer, son bord pour le redimensionner.
        </Text>
      )}
    </Stack>
  );
}

interface DataColumnsPanelProps<R> {
  columns: readonly DataColumn<R>[];
  layout: ColumnLayout;
  onLayoutChange: (layout: ColumnLayout) => void;
  /** Layout « Colonnes par défaut » goes back to (a view: that of its new views), null while unknown (the button disabled). Optional. Default = empty (the app's columns). */
  defaultLayout?: ColumnLayout | null;
  /** Height the list takes at most, scrolling beyond. Optional. Default = none. */
  maxHeight?: number;
  /** Its rows show as a tree: the choice of the column of the tree. Optional. Default = false. */
  tree?: boolean;
  /** The lists open in place (in a popover: rendered in a portal, a click in them would close it). Optional. Default = false. */
  inPopover?: boolean;
}

/** Empty layout: the columns of the app, those hidden by default hidden, none pinned, the label carrying the tree. */
const APP_LAYOUT: Readonly<ColumnLayout> = Object.freeze({ columnOrder: [], hiddenColumns: [], columnSizing: {}, pinnedColumns: [], treeColumn: null });

/**
 * Choice of the column carrying the tree of a table (its chevron and the indentation of the sub-rows), the label by
 * default; a hidden column chosen falls back on the label, as the table says under the choice.
 * @param {{ columns: readonly DataColumn<R>[], layout: ColumnLayout, onLayoutChange: (layout: ColumnLayout) => void, inPopover: boolean }} props Columns, layout and its change, lists open in place.
 * @returns {JSX.Element} Choice.
 */
function TreeColumnSelect<R>({ columns, layout, onLayoutChange, inPopover }: { columns: readonly DataColumn<R>[]; layout: ColumnLayout; onLayoutChange: (layout: ColumnLayout) => void; inPopover: boolean }) {
  const byId = mapById(columns);
  const shown = shownColumns(columns, layout);
  const fallback = treeColumnId(shown, layout);
  const chosen = layout.treeColumn && byId.has(layout.treeColumn) ? layout.treeColumn : fallback;
  // A hidden column chosen: the tree goes back to the label (or the first column shown) until it is shown.
  const hidden = layout.treeColumn !== null && layout.treeColumn !== fallback && byId.has(layout.treeColumn);
  return (
    <Select
      label="Colonne de l’arbre"
      size="xs"
      data={columnOrder(columns, layout).map((id) => ({ value: id, label: byId.get(id)!.label }))}
      value={chosen}
      onChange={(id) => id && onLayoutChange({ ...layout, treeColumn: id === LABEL_COLUMN ? null : id })}
      allowDeselect={false}
      description={hidden && fallback ? `Colonne masquée : l’arbre reste sur « ${byId.get(fallback)?.label ?? fallback} » tant qu’elle l’est.` : 'Porte le chevron et le retrait des sous-éléments.'}
      comboboxProps={inPopover ? { withinPortal: false } : undefined}
    />
  );
}

/**
 * Columns of a data table, from its layout.
 * @param {DataColumnsPanelProps<R>} props Component props.
 * @returns {JSX.Element} Panel.
 */
export function DataColumnsPanel<R>({ columns, layout, onLayoutChange, defaultLayout = APP_LAYOUT, maxHeight, tree = false, inPopover = false }: DataColumnsPanelProps<R>) {
  const byId = mapById(columns);
  // In the order of the screen: the pinned columns first.
  const items = pinnedFirst(
    columnOrder(columns, layout).map((id) => {
      const column = byId.get(id)!;
      return { id, label: column.label, locked: column.locked, visible: !isHidden(column, layout), pinned: isPinned(layout, id) };
    }),
    layout,
  );
  return (
    <Stack gap="xs">
      {tree && <TreeColumnSelect columns={columns} layout={layout} onLayoutChange={onLayoutChange} inPopover={inPopover} />}
      <ColumnsList
        items={items}
        onReorder={(order) => onLayoutChange(withOrder(columns, layout, order))}
        onToggle={(id, visible) => onLayoutChange(withVisibility(columns, layout, id, visible))}
        onPin={(id) => onLayoutChange(withPinned(layout, id, !isPinned(layout, id)))}
        onReset={() => defaultLayout && onLayoutChange({ ...defaultLayout })}
        resetDisabled={!defaultLayout}
        maxHeight={maxHeight}
      />
    </Stack>
  );
}
