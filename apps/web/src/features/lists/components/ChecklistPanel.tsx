import { StateButton } from '../../../components/data-table/cells/StateButton';
import { SectionHeader } from '../../../components/page/SectionHeader';
import { plural, countOf } from '../../../lib/text';
import { Stack, Text } from '@mantine/core';
import { ArrowCounterClockwiseIcon, ClipboardTextIcon, PlusIcon } from '@phosphor-icons/react';
import { DataTable } from '../../../components/data-table/table/DataTable';
import { bulkCellLabels, bulkSaver } from '../../../components/data-table/selection/bulk-edit';
import { EditableNumber, EditableText, EditableMarkdown } from '../../../components/data-table/cells/EditableCells';
import { RowActions } from '../../../components/data-table/cells/RowActions';
import { StackedValues } from '../../../components/data-table/cells/StackedValues';
import { useDataView } from '../../../components/data-table/views/use-data-view';
import { confirmDestructive } from '../../../components/dialogs/confirm-destructive';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { TableSkeleton } from '../../../components/feedback/Skeletons';
import { openFormPanel } from '../../../components/panels/panels';

import * as fmt from '../../../lib/format';
import { ON_ERROR } from '../../../components/feedback/notify';
import { useShoppingData } from '../../shopping/api';
import { useChecklist, useListMutations, type ChecklistItem, type ListOwner } from '../api';
import { ListLinksField } from './ListLinksField';
import { deleteRowsAction, rowMenuEntry } from '../../../components/data-table/selection/selection-actions';
import type { SelectionAction } from '../../../components/data-table/selection/SelectionBar';
import { selectedLabel } from '../../../components/data-table/selection/selection-label';
import { ListPicker } from './ListPicker';
import { CHECKLIST_DONE_STATES, useChecklistColumns } from '../hooks/use-list-columns';
import { CONSUMABLE_STATES } from '../../shopping/lib/product-columns';
import { AddRowField } from '../../../components/data-table/cells/AddRowField';
import { itemGroupFields } from '../lib/list-format';
import { checklistItemSchema } from '@ordo/shared';

import { CategoryCell, UnitCell } from '../../shopping/components/shopping-cells';
import { ActionButton } from '../../../components/actions/ActionButton';

type ItemChange = { label?: string; categoryId?: string | null; quantity?: number | null; unitId?: string | null; note?: string | null; consumable?: boolean; checked?: boolean };

/**
 * Checklist of a routine or an event occurrence, or of a task: made of its lists when first opened, then ticked and
 * changed freely (items added, changed, removed; lists added); made again from its lists on demand.
 * @param {{ owner: ListOwner, occurrenceDate?: string | null }} props Owner, and the occurrence (routine, event).
 * @returns {JSX.Element} Panel.
 */
export function ChecklistPanel({ owner, occurrenceDate = null }: { owner: ListOwner; occurrenceDate?: string | null }) {
  const { data: checklist, isPending } = useChecklist({ ...owner, occurrenceDate });
  const { data: shopping } = useShoppingData();
  const mutations = useListMutations();
  const categories = shopping?.shoppingCategories ?? [];
  const columns = useChecklistColumns(checklist);
  const view = useDataView({ tableKey: 'checklist', getKey: (item) => item.id, columns, rows: checklist?.items ?? [], title: 'Liste à cocher' });

  /**
   * Saves a change of an item: its tick, or the fields changed only.
   * @param {ChecklistItem} item Item.
   * @param {ItemChange} change Change.
   * @returns {void}
   */
  const saveItem = (item: ChecklistItem, { checked, ...fields }: ItemChange) => {
    if (checked !== undefined) return mutations.setChecked.mutate({ ids: [item.id], checked }, ON_ERROR);
    if (Object.keys(fields).length) mutations.updateChecklistItem.mutate({ id: item.id, input: fields }, ON_ERROR);
  };
  /**
   * « Retirer » of items, on one row or a selection, confirmed: their ticks are lost, what they took from the stock goes back.
   * @param {readonly ChecklistItem[]} rows Items.
   * @param {() => void} [clear] Clears the selection once done. Optional.
   * @returns {SelectionAction} Action.
   */
  const removeItemsAction = (rows: readonly ChecklistItem[], clear: () => void = () => {}): SelectionAction => {
    const one = rows.length === 1;
    return deleteRowsAction(rows, {
      label: 'Retirer',
      title: one ? 'Retirer l’élément' : 'Retirer les éléments',
      risks: `${one ? `« ${rows[0].label} »` : countOf(rows.length, 'élément')} ${plural(rows.length, 'sera retiré', 'seront retirés')} de la liste à cocher, avec ${plural(rows.length, 'sa coche', 'leurs coches')} ; ce qu’${plural(rows.length, 'il avait', 'ils avaient')} sorti du stock y sera rendu.`,
      remove: (item) => mutations.removeChecklistItem.mutateAsync(item.id),
      done: one ? 'Élément retiré.' : `${countOf(rows.length, 'élément')} ${plural(rows.length, 'retiré')}.`,
      clear,
    });
  };
  const cellLabelOf = bulkCellLabels(view, (item) => item.label);
  const bulk = bulkSaver<ChecklistItem, ItemChange>(view, saveItem);

  if (isPending) return <TableSkeleton rows={4} />;
  if (!checklist)
    return (
      <Stack gap="md">
        <EmptyState compact icon={<ClipboardTextIcon aria-hidden />} message="Aucune liste : ajoutez-en pour faire la liste à cocher." />
        <ListLinksField owner={owner} />
      </Stack>
    );
  const done = checklist.items.filter((item) => item.checkedAt).length;

  return (
    <Stack gap="md">
      <SectionHeader
        description={
          <>
            {done} / {checklist.items.length} {plural(done, 'fait')}
            {occurrenceDate ? ` · ${fmt.dayLong(occurrenceDate)}` : ''}
          </>
        }
        actions={
          <>
            <ActionButton
              priority="secondary"
              size="xs"
              icon={<PlusIcon aria-hidden />}
              onClick={() =>
                openFormPanel('Ajouter une liste', (close) => (
                  <ListPicker onAdd={(listId, multiplier) => mutations.addToChecklist.mutateAsync({ id: checklist.id, listId, multiplier })} onDone={close} />
                ))
              }
            >
              Ajouter une liste
            </ActionButton>
            <ActionButton
              priority="tertiary"
              icon={<ArrowCounterClockwiseIcon aria-hidden />}
              onClick={() =>
                confirmDestructive({
                  title: 'Refaire la liste à cocher',
                  risks: 'La liste à cocher sera refaite à partir des listes : ce qui est coché, ajouté ou modifié dans cette liste à cocher sera perdu.',
                  run: () => mutations.resetChecklist.mutateAsync(checklist.id),
                  done: 'Liste à cocher refaite.',
                })
              }
            >
              Refaire depuis les listes
            </ActionButton>
          </>
        }
      />
      <DataTable
        view={view}
        verticalSpacing={4}
        selectionLabel={(count) => selectedLabel(count, ['élément', 'éléments'], false)}
        selectionActions={(rows, clear) => [
          removeItemsAction(rows, clear),
        ]}
        bar={{ searchLabel: 'Rechercher (élément, description)' }}
        empty={<EmptyState icon={<ClipboardTextIcon aria-hidden />} message="Aucun élément : tapez-en un ci-dessous, ou ajoutez une liste." />}
        getKey={(item) => item.id}
        isDone={(item) => Boolean(item.checkedAt)}
        cells={(item) => ({
          done: <StateButton {...CHECKLIST_DONE_STATES} value={Boolean(item.checkedAt)} label={cellLabelOf('done', item, 'Fait')} onChange={(checked) => bulk('done')(item, { checked })} />,
          label: <EditableText value={item.label} label={cellLabelOf('label', item, 'Libellé')} onSave={(next) => next && bulk('label')(item, { label: next })} />,
          quantity: (
            <EditableNumber value={item.quantity ?? null} label={cellLabelOf('quantity', item, 'Quantité')} decimals={3} nullable onSave={(quantity) => bulk('quantity')(item, { quantity })} />
          ),
          unit: <UnitCell value={item.unitId ?? null} label={cellLabelOf('unit', item, 'Unité')} onSave={(unitId) => bulk('unit')(item, { unitId })} />,
          category: (
            <CategoryCell value={item.categoryId ?? null} categories={categories} label={cellLabelOf('category', item, 'Catégorie')} onSave={(categoryId) => bulk('category')(item, { categoryId })} />
          ),
          note: <EditableMarkdown value={item.note ?? null} label={cellLabelOf('note', item, 'Description')} onSave={(note) => bulk('note')(item, { note })} />,
          // Ticked, a consumable item that is a product is taken from the stock.
          consumable: <StateButton {...CONSUMABLE_STATES} value={item.consumable} label={cellLabelOf('consumable', item, 'Consommable')} onChange={(consumable) => bulk('consumable')(item, { consumable })} />,
          sources: (
            <StackedValues>
              {item.sources.map((source) => (
                <Text key={source.id} size="sm" truncate>
                  {source.label}
                </Text>
              ))}
            </StackedValues>
          ),
        })}
        actions={(item) => <RowActions name={item.label} items={[rowMenuEntry(removeItemsAction([item]))]} />}
        addRow={(group) => {
          // In a group, the item takes its value (its category, unit…); none where it cannot be given.
          const fields = group && view.groupColumn ? itemGroupFields(view.groupColumn.id, group.key) : {};
          return (
            fields && (
              <AddRowField
                label="Ajouter un élément"
                where={`dans ${group?.label ?? 'la liste'}`}
                schema={checklistItemSchema.shape.label}
                onCreate={(label) =>
                  mutations.addChecklistItem.mutateAsync({
                    checklistId: checklist.id,
                    input: { productId: null, label, categoryId: null, quantity: null, unitId: null, note: null, consumable: true, ...fields },
                  })
                }
              />
            )
          );
        }}
      />
      <ListLinksField owner={owner} />
    </Stack>
  );
}
