import { Group, Text } from '@mantine/core';
import { readOnlyCells, stateIcons, type YesNoStates } from '../../../components/data-table/table/data-table';
import { YesNoIcon } from '../../../components/data-table/cells/YesNoIcon';
import { StateButton } from '../../../components/data-table/cells/StateButton';
import { shoppingItemSchema, shoppingProductSchema } from '@ordo/shared';
import { useMemo, type ReactNode } from 'react';
import { AddShoppingRow, type ShoppingAdd } from './AddShoppingRow';
import { useShoppingData } from '../api';
import { CategoryCell, ConservationCell, ExpiryCell, PeopleCell, StoreCell, UnitCell } from './shopping-cells';
import { OPTIONAL_STATES } from '../lib/shopping-columns';
import { applyDiff, bulkCellLabels, type BulkChange, bulkSaver } from '../../../components/data-table/selection/bulk-edit';
import { StackedValues } from '../../../components/data-table/cells/StackedValues';
import { EditableNumber, EditableText } from '../../../components/data-table/cells/EditableCells';
import { DataTable, type RowMove } from '../../../components/data-table/table/DataTable';
import { groupingOfColumn, moveToGroup, placeInGroup, listSourceText, type ShoppingFields, type ShoppingRowPatch } from '../lib/shopping-format';
import classes from './Shopping.module.css';
import type { SelectionAction } from '../../../components/data-table/selection/SelectionBar';
import type { DataView } from '../../../components/data-table/views/use-data-view';

/**
 * State of the rows a click toggles (missing, bought): a state button in its own cell before the fields, edited in bulk
 * too.
 */
export interface ShoppingToggle<T> {
  /** Id of its cell in the bulk selection. */
  id: string;
  /** Name of its cell (« Manque », « Acheté »). */
  name: string;
  value: (row: T) => boolean;
  /** Names, icons and click words of its states (those of its column). */
  states: YesNoStates;
  /** Toggles some rows (one, or those of the bulk selection). */
  onChange: (rows: T[], on: boolean) => void;
  /** Whether the state applies to a row (« Manque » of an occasional product does not): its cell empty otherwise. Optional. Default = every row. */
  applies?: (row: T) => boolean;
  /**
   * Whether the state of a row is only shown, not changed (« Manque » of a product followed in stock, told by its
   * stock): its icon (a square, as a data), not a button. Optional. Default = changed on every row.
   */
  shownOnly?: (row: T) => boolean;
  /** Why the state of a row cannot be changed (« Déjà en stock »): its button disabled, this as its tooltip. Optional. Default = none. */
  locked?: (row: T) => string | null;
}

interface ShoppingTableProps<T extends ShoppingFields> {
  /** Every product or item, in their order (to move them). */
  items: T[];
  /** Accessible name of the table. */
  label: string;
  /** Nothing can be changed (a closed or archived list). */
  readOnly?: boolean;
  /** A row that cannot be changed (an archived product), shown dimmed. Optional. */
  rowReadOnly?: (row: T) => boolean;
  /** Saves the fields of a row changed in place or moved to another category (or store): those changed only. */
  onSave: (row: T, changes: ShoppingRowPatch) => void;
  /** State a click switches on a row (missing, or bought), before its fields; changed in bulk too. */
  toggle: ShoppingToggle<T>;
  /** Badge after the name. */
  badge?: (row: T) => ReactNode;
  /** Column after the link (last purchase…). */
  extra?: { title: string; render: (row: T) => ReactNode };
  /** Cells of the columns of their own (stock, delivery…), by column id. Optional. */
  extraCells?: (row: T) => Record<string, ReactNode>;
  /** Buttons at the end of a row. */
  actions: (row: T) => ReactNode;
  /** Text after the name of a category (or store), from the rows in it and in its sub-categories. */
  summary?: (items: T[]) => ReactNode;
  /** Row shown struck through (bought). */
  done?: (row: T) => boolean;
  /** Row shown greyed, not struck through (covered by the stock). Optional. */
  muted?: (row: T) => boolean;
  /** Row added at the end of each group and of the table (still offered under `empty` when there is no row). Optional. */
  add?: ShoppingAdd;
  /** Shown when there is no row at all (with the add row under it). Optional. */
  empty?: ReactNode;
  /** Saved views of the table: the rows it keeps, sorted, its columns, its grouping (as on every table). */
  view: DataView<T>;
  /** Actions on the rows checked that the columns cannot do, in a bar under the table. Optional. */
  selectionActions?: (rows: T[], clear: () => void) => SelectionAction[];
  /** Rows checked, told. Optional. */
  selectionLabel?: (count: number) => string;
}

/**
 * Table of products or items, the data table of every table, grouped as its view says (by category as their tree, by
 * store, way of keeping, person, or any other column; or not): each field changed in place, a row moved to another
 * category, store, way of keeping or person by drag and drop on the heading or a row of its group (only the groups
 * that have rows show), put in the order chosen by hand by drag and drop when the view has no sort (kept in the view,
 * within a group or not), a row adding one at the end of each group (in it) and of the table.
 * @param {ShoppingTableProps<T>} props Component props.
 * @returns {JSX.Element} Table.
 */
export function ShoppingTable<T extends ShoppingFields>({
  items,
  label,
  summary,
  add,
  empty,
  view,
  selectionActions,
  selectionLabel,
  readOnly: tableReadOnly = false,
  rowReadOnly,
  onSave,
  toggle,
  badge,
  extra,
  extraCells,
  actions,
  done,
  muted,
}: ShoppingTableProps<T>) {
  const { data } = useShoppingData();
  const allCategories = useMemo(() => data?.shoppingCategories ?? [], [data]);
  // Category, store, way of keeping or people the view groups by (a drop or an add in a group sets it); null: another.
  const grouping = groupingOfColumn(view.groupColumn?.id);
  // A change in a cell saves its row, or every row of the bulk selection of its column.
  const cellLabelOf = bulkCellLabels(view, (item) => item.label);
  const saveCell = bulkSaver<T, ShoppingRowPatch>(view, (row, patch) => Object.keys(patch).length > 0 && onSave(row, patch));
  // The toggle of a row, or of every row of its bulk selection (all at once).
  const saveToggle = (row: T, on: boolean) =>
    bulkSaver<T, boolean>(
      view,
      (target, value) => toggle.onChange([target], value),
      (targets, change) => toggle.onChange(targets, change(targets[0])),
    )(toggle.id)(row, on);

  /**
   * Moves a dropped row to the group it was dropped in (another category, store, way of keeping or person); its place
   * chosen by hand is kept in the view (its manual order).
   * @param {RowMove} move Drop.
   * @returns {void}
   */
  const handleMove = (move: RowMove) => {
    if (move.groupKey === undefined || !grouping) return;
    const row = items.find((item) => item.id === move.key);
    if (row && rowReadOnly?.(row)) return;
    const change = row ? moveToGroup(row, grouping, move.fromGroupKey || null, move.groupKey || null) : null;
    if (row && change) onSave(row, change);
  };

  /**
   * Cells of a product or an item, its fields changed in place.
   * @param {T} item Row.
   * @returns {Record<string, ReactNode>} Cells, by column.
   */
  const cells = (item: T): Record<string, ReactNode> => {
    const readOnly = tableReadOnly || Boolean(rowReadOnly?.(item));
    /**
     * Saves some fields of the row (or of its bulk selection).
     * @param {string} column Column.
     * @param {BulkChange<T, ShoppingRowPatch>} patch Changed fields.
     * @returns {void}
     */
    const save = (column: string, patch: BulkChange<T, ShoppingRowPatch>) => saveCell(column)(item, patch);
    const name = item.label;
    return {
      // Columns without an editor of their own: their text.
      ...readOnlyCells(view.columns, item),
      label: (
        <>
          <Group gap={4} wrap="nowrap">
            <EditableText
              value={name}
              label={cellLabelOf('label', item, 'Libellé')}
              schema={shoppingItemSchema.shape.label}
              strong
              readOnly={readOnly}
              onSave={(value) => value && save('label', { label: value })}
            />
            {badge?.(item)}
          </Group>
          {item.note && (
            <Text size="xs" c="dimmed" lineClamp={1} px={4} title={item.note}>
              {item.note}
            </Text>
          )}
        </>
      ),
      category: (
        <CategoryCell
          value={item.categoryId ?? null}
          categories={allCategories}
          label={cellLabelOf('category', item, 'Catégorie')}
          readOnly={readOnly}
          onSave={(categoryId) => save('category', { categoryId })}
        />
      ),
      store: (
        <StoreCell
          value={item.storeId ?? null}
          stores={data?.shoppingStores ?? []}
          label={cellLabelOf('store', item, 'Magasin')}
          readOnly={readOnly}
          onSave={(storeId) => save('store', { storeId })}
        />
      ),
      // An item of a list: its quantity to buy is read (read only), its quantity wanted typed in its own cell.
      quantity: (
        <EditableNumber
          value={item.quantity ?? null}
          label={cellLabelOf('quantity', item, 'wanted' in item ? 'À acheter' : 'Quantité')}
          decimals={3}
          min={0}
          schema={shoppingProductSchema.shape.quantity}
          readOnly={readOnly || 'wanted' in item}
          onSave={(quantity) => save('quantity', { quantity })}
        />
      ),
      wanted: 'wanted' in item && (
        <EditableNumber
          value={(item.wanted as number | null | undefined) ?? null}
          label={cellLabelOf('wanted', item, 'Quantité voulue')}
          decimals={3}
          min={0}
          schema={shoppingItemSchema.shape.wanted}
          readOnly={readOnly}
          onSave={(wanted) => save('wanted', { wanted })}
        />
      ),
      unit: <UnitCell value={item.unitId ?? null} label={cellLabelOf('unit', item, 'Unité')} readOnly={readOnly} onSave={(unitId) => save('unit', { unitId })} />,
      unitPrice: (
        <EditableNumber
          amount
          value={item.unitPrice ?? null}
          label={cellLabelOf('unitPrice', item, 'Prix unitaire estimé')}
          min={0}
          schema={shoppingItemSchema.shape.unitPrice}
          readOnly={readOnly}
          onSave={(unitPrice) => save('unitPrice', { unitPrice })}
        />
      ),
      conservation: (
        <ConservationCell
          perishable={item.perishable}
          storageId={item.storageId ?? null}
          storages={data?.shoppingStorages ?? []}
          label={cellLabelOf('conservation', item, 'Conservation')}
          readOnly={readOnly}
          onSave={(conservation) => save('conservation', (target) => ({ ...conservation, expiresAt: conservation.perishable ? (target.expiresAt ?? null) : null }))}
        />
      ),
      expiresAt: (
        <ExpiryCell
          value={item.expiresAt ?? null}
          disabled={!item.perishable}
          label={cellLabelOf('expiresAt', item, 'Date de péremption')}
          readOnly={readOnly}
          onSave={(expiresAt) => save('expiresAt', (target) => (target.perishable ? { expiresAt } : {}))}
        />
      ),
      people: (
        <PeopleCell
          memberIds={item.memberIds}
          relationIds={item.relationIds}
          label={cellLabelOf('people', item, 'Bénéficiaires')}
          readOnly={readOnly}
          onSave={(chosen) =>
            save('people', (target) => ({ memberIds: applyDiff(target.memberIds, item.memberIds, chosen.memberIds), relationIds: applyDiff(target.relationIds, item.relationIds, chosen.relationIds) }))
          }
        />
      ),
      url: (
        <EditableText
          link
          value={item.url ?? null}
          label={cellLabelOf('url', item, 'Lien')}
          placeholder="https://…"
          schema={shoppingItemSchema.shape.url}
          readOnly={readOnly}
          onSave={(url) => save('url', { url })}
        />
      ),
      // An item of a list (a product has none): not needed, bought if possible.
      optional: 'optional' in item && (
        <StateButton {...OPTIONAL_STATES} value={Boolean(item.optional)} label={cellLabelOf('optional', item, 'Facultatif')} readOnly={readOnly} onChange={(optional) => save('optional', { optional })} />
      ),
      // Lists an item of a list comes from, with what each asks for (products have none).
      lists: 'listSources' in item && Array.isArray(item.listSources) && (
        <StackedValues>
          {(item.listSources as { id: string; label: string; quantity: number | null; needed?: number | null }[]).map((source) => (
            <Text key={source.id} size="sm" truncate>
              {listSourceText(source, item.unit ?? null)}
            </Text>
          ))}
        </StackedValues>
      ),
      extra: extra?.render(item),
      ...extraCells?.(item),
    };
  };

  return (
    <DataTable
      view={view}
      getKey={(item) => item.id}
      toolbar={false}
      framed
      verticalSpacing={2}
      aria-label={label}
      className={classes.table}
      // eslint-disable-next-line no-restricted-syntax -- the progress of the purchases of a group (« 3 / 5 »), not a total.
      groupSummary={summary}
      onMoveRow={tableReadOnly ? undefined : handleMove}
      orderInView
      readOnly={tableReadOnly ? () => true : rowReadOnly}
      isArchived={rowReadOnly}
      rowProps={(item) => ({ className: classes.itemRow, 'data-done': done?.(item) || undefined, 'data-muted': muted?.(item) || undefined })}
      leading={{
        id: toggle.id,
        width: 52,
        header: null,
        cell: (item) =>
          toggle.applies?.(item) === false ? null : toggle.shownOnly?.(item) ? (
            <YesNoIcon value={toggle.value(item)} labels={toggle.states.labels} icons={stateIcons(toggle.states)} />
          ) : (
            <StateButton
              {...toggle.states}
              value={toggle.value(item)}
              label={cellLabelOf(toggle.id, item, toggle.name)}
              hint={toggle.locked?.(item) ?? undefined}
              readOnly={tableReadOnly || Boolean(rowReadOnly?.(item)) || Boolean(toggle.locked?.(item))}
              onChange={(on) => saveToggle(item, on)}
            />
          ),
      }}
      empty={empty}
      cells={cells}
      actions={(item) => (
        <Group gap={2} wrap="nowrap" justify="flex-end">
          {actions(item)}
        </Group>
      )}
      addRow={
        add && !tableReadOnly
          ? (group) => <AddShoppingRow {...add} place={grouping ? placeInGroup(grouping, group?.key || null) : {}} groupName={(grouping && group?.label) || label} />
          : undefined
      }
      selectionActions={selectionActions}
      selectionLabel={selectionLabel}
    />
  );
}
