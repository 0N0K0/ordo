import { DraftButton } from '../../../components/actions/DraftButton';
import { StateButton } from '../../../components/data-table/cells/StateButton';
import { DetailNotFound } from '../../../components/feedback/DetailNotFound';
import { formCallbacks } from '../../../components/feedback/form-feedback';
import { useAppForm } from '../../../hooks/use-app-form';
import { useFieldSave } from '../../../hooks/use-field-save';
import { SaveStatus } from '../../../components/feedback/SaveStatus';
import { listSelectProps } from '../../../components/items/item-look';

import { PAGES, listPath } from '../../../app/pages';
import { optionalNumberProps } from '../../../components/inputs/number-format';
import { Paper, SimpleGrid, Stack, Text, Textarea } from '@mantine/core';
import { NumberField } from '../../../components/inputs/NumberField';
import { BatchMultiSelect } from '../../../components/inputs/BatchMultiSelect';
import { BasketIcon, ClipboardTextIcon, CookingPotIcon, ListPlusIcon, PlusIcon, TrashIcon } from '@phosphor-icons/react';
import { ListToShoppingList } from '../components/ListToShoppingList';
import { useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router';
import { ActionButton } from '../../../components/actions/ActionButton';
import { PageHeader } from '../../../components/page/PageHeader';
import { DataTable } from '../../../components/data-table/table/DataTable';
import { applyDiff, bulkCellLabels, bulkSaver } from '../../../components/data-table/selection/bulk-edit';
import { EditableNumber, EditableSelect, EditableText, EditableMarkdown } from '../../../components/data-table/cells/EditableCells';
import { RowActions } from '../../../components/data-table/cells/RowActions';
import { useDataView } from '../../../components/data-table/views/use-data-view';
import { confirmDestructive } from '../../../components/dialogs/confirm-destructive';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { DetailSkeleton } from '../../../components/feedback/Skeletons';
import { openFormPanel } from '../../../components/panels/panels';

import { ON_ERROR } from '../../../components/feedback/notify';
import { Comments } from '../../comments/components/Comments';
import { useShoppingData } from '../../shopping/api';
import { ProjectSelect } from '../../tasks/components/task-ui';
import { useTaskContext } from '../../tasks/hooks/use-task-context';
import { listsKey, useList, useListCategories, useListMutations, useLists, type ListDetail, type ListDetailItem } from '../api';
import { ListPicker } from '../components/ListPicker';
import { ListName } from '../components/ListName';
import { archiveEntry } from '../../../components/actions/archive-entries';
import { useSetArchived } from '../../../hooks/use-set-archived';
import { ArchivedBadge } from '../../../components/feedback/ArchivedBadge';
import { itemGroupFields, listInput } from '../lib/list-format';
import { AddRowField } from '../../../components/data-table/cells/AddRowField';
import type { RowGroup } from '../../../components/data-table/table/table-engine';
import { ListsPageSettings } from '../components/ListsSettings';
import { useListItemColumns } from '../hooks/use-list-columns';
import { CONSUMABLE_STATES } from '../../shopping/lib/product-columns';
import { OPTIONAL_STATES } from '../../shopping/lib/shopping-columns';
import { deleteRowsAction, duplicateRowsAction, rowMenuEntry } from '../../../components/data-table/selection/selection-actions';
import { selectedLabel } from '../../../components/data-table/selection/selection-label';
import { CategoryCell, ConservationCell, PeopleCell, StoreCell, UnitCell } from '../../shopping/components/shopping-cells';
import { firstIssue, newListMultiplierSchema, LIST_MULTIPLIER_MIN, LIST_PORTIONS_MAX, listItemSchema, listSchema, listWouldLoop, shoppingItemSchema, type ListInput, type ListItemInput } from '@ordo/shared';
import { ListUseForm } from '../components/ListUseForm';
import { countOf, plural, sameName } from '../../../lib/text';
import { FormActions } from '../../../components/dialogs/FormActions';
import { DetailHeader } from '../../../components/page/DetailHeader';
import { SavedCountdownsField } from '../../countdowns/components/SavedCountdownsField';
import { useCountdownMenuEntries } from '../../countdowns/hooks/use-saved-countdowns';
import { listCountdownItem } from '../lib/list-countdowns';
import { deleteListsAction } from '../lib/delete-lists';
import { LabelField } from '../../../components/inputs/LabelField';
import { ColorField } from '../../../components/inputs/ColorField';
import { IconField } from '../../../components/inputs/IconField';
import { formIconProps } from '../../../components/inputs/icon-field';
import { offeredProducts } from '../../shopping/lib/shopping-format';

type ItemChange = Partial<Omit<ListItemInput, 'id'>>;

/**
 * Products added to a list at once.
 * @param {{ listId: string, onDone: () => void }} props List, and what follows.
 * @returns {JSX.Element} Form.
 */
function ListProductsForm({ listId, onDone }: { listId: string; onDone: () => void }) {
  const { data } = useShoppingData();
  const { addProducts } = useListMutations();
  const [ids, setIds] = useState<string[]>([]);
  // The archived products are not offered (as on a list).
  const products = offeredProducts(data).map((product) => ({ value: product.id, label: product.label }));
  return (
    <Stack gap="md">
      <BatchMultiSelect
        label="Produits"
        placeholder="Rechercher un produit…"
        searchable
        data={products}
        value={ids}
        onChange={setIds}
        data-autofocus
        comboboxProps={{ withinPortal: false }}
      />
      <FormActions
        onCancel={onDone}
        submitLabel="Ajouter"
        disabled={!ids.length}
        loading={addProducts.isPending}
        onSubmit={() =>
          addProducts.mutate(
            { listId, productIds: ids },
            formCallbacks(null, (added) => `${countOf(added.length, 'élément')} ${plural(added.length, 'ajouté')}.`, onDone),
          )
        }
      />
    </Stack>
  );
}

/** Values of the fields of a list: its fields, its color as typed ('' for none), and the image chosen or removed. */
type ListValues = Omit<ListInput, 'color'> & { color: string; icon: File | null; removeIcon: boolean } & Record<string, unknown>;

/**
 * Fields of a list as the form holds them (no image chosen).
 * @param {ListDetail} list List.
 * @returns {ListValues} Values.
 */
const listValues = (list: ListDetail): ListValues => ({ ...listInput(list, {}), color: list.color ?? '', icon: null, removeIcon: false });

/**
 * Name, project, categories, portions, color, image and note of a list, each saved as soon as it changes, that field only (the texts on
 * leaving them, `useFieldSave`, `SaveStatus`), the list given back written in the cache and followed; read only when
 * it is archived. Its saved timers
 * (« Minuteurs », saved on their own).
 * @param {{ list: ListDetail }} props List.
 * @returns {JSX.Element} Fields.
 */
function ListFields({ list }: { list: ListDetail }) {
  const { update } = useListMutations();
  const { data: categories } = useListCategories();
  const { context } = useTaskContext();
  const base = useAppForm<ListValues>({ initialValues: listValues(list), schema: listSchema });
  const { form, saving, commitProps } = useFieldSave(base, {
    save: (changes) =>
      update.mutateAsync({
        id: list.id,
        input: { ...changes, ...(changes.note !== undefined && { note: changes.note || null }), ...(changes.color !== undefined && { color: changes.color || null }) },
      }),
    schema: listSchema,
    saved: listValues(list),
    onBlur: ['label', 'note', 'color', 'portions'],
    readOnly: list.archived,
  });
  return (
    <Paper withBorder radius="md" p="md">
      <form noValidate onSubmit={form.onSubmit(() => undefined)}>
        <Stack gap="sm">
          {!list.archived && <SaveStatus saving={saving} />}
          <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="sm">
            <LabelField sticky={false} readOnly={list.archived} {...form.getInputProps('label')} />
            {context && (
              <ProjectSelect
                context={context}
                label="Projet"
                placeholder="Aucun : liste de l’espace"
                clearable={!list.archived}
                readOnly={list.archived}
                {...form.getInputProps('projectId')}
                onChange={(projectId) => form.setFieldValue('projectId', projectId || null)}
              />
            )}
            <BatchMultiSelect
              label="Catégories"
              placeholder={form.values.categoryIds.length ? undefined : 'Aucune'}
              searchable
              readOnly={list.archived}
              {...listSelectProps(categories ?? [], undefined, list.categoryIds)}
              {...form.getInputProps('categoryIds')}
            />
          </SimpleGrid>
          <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="sm">
            <NumberField
              label="Portions"
              description="Pour combien elle est faite : demandée pour 6, une liste pour 4 compte 1,5 fois."
              placeholder="Aucune"
              allowDecimal={false}
              allowNegative={false}
              min={1}
              max={LIST_PORTIONS_MAX}
              readOnly={list.archived}
              {...optionalNumberProps(form, 'portions')}
            />
            <ColorField placeholder="Aucune" readOnly={list.archived} {...commitProps('color')} />
            {!list.archived && <IconField {...formIconProps(form, 'icon', 'removeIcon')} currentUrl={list.iconUrl ?? null} name={form.values.label} color={form.values.color || null} />}
          </SimpleGrid>
          <Textarea label="Note" autosize minRows={1} maxRows={8} readOnly={list.archived} {...form.getInputProps('note')} value={form.values.note ?? ''} />
          <SavedCountdownsField target="LIST" id={list.id} value={list.savedCountdownIds} invalidate={[listsKey]} readOnly={list.archived} />
        </Stack>
      </form>
    </Paper>
  );
}

/**
 * Page of a list: its fields, and its items in a table like every other (each field changed in place, and in bulk;
 * their comments); items added by their label, or from the products. Archived, it is read only (« Restaurer »,
 * « Supprimer »).
 * @returns {JSX.Element} Page.
 */
export function ListPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data: list, isPending } = useList(id);
  const { data: shopping } = useShoppingData();
  const { data: lists } = useLists();
  const mutations = useListMutations();
  const setArchived = useSetArchived('LIST', [listsKey]);
  const countdownEntries = useCountdownMenuEntries();
  // Not archived (as on a list; the current one kept in its cell).
  const offered = offeredProducts(shopping);
  const shoppingCategories = shopping?.shoppingCategories ?? [];
  const columns = useListItemColumns(list);
  const view = useDataView({ tableKey: 'list-items', getKey: (item) => item.id, columns, rows: list?.items ?? [], title: list?.label ?? 'Liste' });
  const cellLabelOf = bulkCellLabels(view, (item) => item.label);
  const bulk = bulkSaver<ListDetailItem, ItemChange>(
    view,
    // A line that is a list has none of these fields (its multiplier is saved on its own).
    (item, change) => !list?.archived && !item.childListId && Object.keys(change).length > 0 && mutations.updateItem.mutate({ id: item.id, input: change }, ON_ERROR),
  );

  if (isPending) return <DetailSkeleton />;
  if (!list) return <DetailNotFound what="Cette liste" feminine backTo={PAGES.lists.path} backLabel={PAGES.lists.label} />;

  const locked = list.archived;
  const listById = new Map((lists ?? []).map((other) => [other.id, other]));
  /**
   * Lists a list contains (its lines that are lists), as the lists of lists hold them.
   * @param {string} id List.
   * @returns {string[]} Lists contained.
   */
  const childrenOf = (id: string): string[] => (listById.get(id)?.items ?? []).flatMap((line) => (line.childListId ? [line.childListId] : []));
  const remove = rowMenuEntry(deleteListsAction([list], (row) => mutations.remove.mutateAsync(row.id).then(() => navigate(PAGES.lists.path))));

  /**
   * Row adding an item by its label, at the end of the table or of a group (the item takes the value of its group); a
   * label that is a product becomes it (its category and unit with it). None while archived.
   * @param {RowGroup<ListDetailItem> | null} group Group it adds to (null: the table).
   * @returns {ReactNode} Add row, or nothing.
   */
  const addRow = (group: RowGroup<ListDetailItem> | null): ReactNode => {
    const fields = group && view.groupColumn ? itemGroupFields(view.groupColumn.id, group.key) : {};
    if (locked || !fields) return null;
    return (
      <AddRowField
        label="Ajouter un élément"
        where={`dans ${group?.label ?? 'la liste'}`}
        schema={listItemSchema.shape.label}
        onCreate={(text) => {
          const product = offered.find((other) => sameName(other.label, text));
          return mutations.addItem.mutateAsync({
            listId: list.id,
            input: {
              productId: product?.id ?? null,
              label: product?.label ?? text,
              categoryId: product?.categoryId ?? null,
              quantity: null,
              unitId: product?.unitId ?? null,
              note: null,
              consumable: product?.consumable ?? true,
              ...fields,
            },
          });
        }}
      />
    );
  };

  /**
   * Cells of a line that is a list: its name (a link to it, its avatar) and its multiplier, changed in place; it has
   * none of the other fields.
   * @param {ListDetailItem} item Line.
   * @returns {Record<string, ReactNode>} Cells.
   */
  const childCells = (item: ListDetailItem): Record<string, ReactNode> => {
    const child = listById.get(item.childListId!);
    return {
      label: child ? <ListName list={child} /> : <Text size="sm">{item.label}</Text>,
      product: null,
      category: null,
      quantity: (
        <EditableNumber
          value={item.multiplier ?? 1}
          readOnly={locked}
          label={cellLabelOf('quantity', item, 'Multiplicateur')}
          suffix="fois"
          min={LIST_MULTIPLIER_MIN}
          max={999}
          validate={(value) => firstIssue(newListMultiplierSchema, value)}
          onSave={(multiplier) => multiplier !== null && mutations.setChildMultiplier.mutate({ id: item.id, multiplier }, ON_ERROR)}
        />
      ),
      unit: null,
      consumable: null,
      store: null,
      conservation: null,
      people: null,
      url: null,
      optional: null,
      note: null,
    };
  };

  return (
    <Stack gap="lg">
      <DetailHeader
        back={{ to: PAGES.lists.path, label: PAGES.lists.label }}
        page={<PageHeader title={PAGES.lists.label} />}
        title={list.label}
        badges={list.archived && <ArchivedBadge feminine />}
        subtitle={
          <Text size="sm" c="dimmed">
            {`${countOf(list.items.length, 'élément')}${list.usedBy ? ` · rattachée à ${countOf(list.usedBy, 'routine')}, ${plural(list.usedBy, 'évènement')} ou ${plural(list.usedBy, 'tâche')}` : ''}${list.containedBy ? ` · contenue dans ${countOf(list.containedBy, 'liste')}` : ''}`}
          </Text>
        }
        actions={
          <>
            <DraftButton kind="LIST" item={list} type="Liste" feminine readOnly={list.archived} size="input-sm" />
            {!list.archived && (
              <ActionButton
                priority="secondary"
                icon={<CookingPotIcon aria-hidden />}
                onClick={() => openFormPanel(`Utiliser « ${list.label} »`, (close) => <ListUseForm listId={list.id} label={list.label} portions={list.portions} onDone={close} />)}
              >
                Utiliser cette liste
              </ActionButton>
            )}
          </>
        }
        menu={{
          name: list.label,
          items: [
            // Saved at once, then its page opens.
            !list.archived &&
              rowMenuEntry(duplicateRowsAction([list], { duplicate: (source) => mutations.duplicate.mutateAsync(source.id), done: 'Liste dupliquée.', open: (copy) => void navigate(listPath(copy.id)) })),
            !list.archived && {
              label: 'Ajouter à une liste d’achats…',
              icon: <BasketIcon aria-hidden />,
              // A draft is added nowhere.
              disabled: list.draft,
              hint: list.draft ? 'Liste en brouillon : rendez-la active pour l’ajouter.' : undefined,
              onClick: () => openFormPanel(`Ajouter « ${list.label} » à une liste d’achats`, (close) => <ListToShoppingList list={list} onDone={close} />),
            },
            archiveEntry({ archived: list.archived, draft: list.draft, type: 'Liste', label: list.label, feminine: true }, setArchived, list.id),
            remove,
            // « Lancer » its saved timers.
            ...(list.archived ? [] : countdownEntries(list, listCountdownItem(list))),
          ],
        }}
      />
      <ListFields key={list.id} list={list} />
      <DataTable
        framed
        view={view}
        selectionLabel={(count) => selectedLabel(count, ['élément', 'éléments'], false)}
        readOnly={locked ? () => true : undefined}
        selectionActions={
          locked
            ? undefined
            : (rows, clear) => [
                deleteRowsAction(rows, {
                  label: 'Retirer',
                  title: 'Retirer les éléments',
                  risks: `${countOf(rows.length, 'élément')} ${plural(rows.length, 'sera retiré', 'seront retirés')} de la liste.`,
                  removeAll: (items) => mutations.removeItems.mutateAsync(items.map((item) => item.id)),
                  done: `${countOf(rows.length, 'élément')} ${plural(rows.length, 'retiré')}.`,
                  clear,
                }),
              ]
        }
        verticalSpacing="xs"
        bar={{
          searchLabel: 'Rechercher (élément, description)',
          actions: (
            <>
              <ActionButton
                icon={<ListPlusIcon aria-hidden />}
                priority="secondary"
                disabled={locked}
                onClick={() => openFormPanel('Ajouter des produits', (close) => <ListProductsForm listId={list.id} onDone={close} />)}
              >
                Depuis les produits
              </ActionButton>
              <ActionButton
                icon={<ClipboardTextIcon aria-hidden />}
                priority="secondary"
                disabled={locked}
                onClick={() =>
                  openFormPanel('Ajouter une liste', (close) => (
                    <ListPicker
                      description="Ses éléments comptent dans cette liste, multipliés : la changer change cette liste ; les listes d’achats et listes à cocher déjà faites gardent leur copie."
                      offered={(other) => !listWouldLoop(childrenOf, list.id, other.id)}
                      withPortions={false}
                      onAdd={(childListId, multiplier) => mutations.addChild.mutateAsync({ listId: list.id, childListId, multiplier })}
                      onDone={close}
                    />
                  ))
                }
              >
                Une liste
              </ActionButton>
            </>
          ),
        }}
        empty={
          <EmptyState
            icon={<ClipboardTextIcon aria-hidden />}
            message={locked ? 'Aucun élément.' : 'Aucun élément : tapez-en un ci-dessous, ou ajoutez des produits.'}
          />
        }
        addRow={locked ? undefined : addRow}
        getKey={(item) => item.id}
        cells={(item) =>
          item.childListId
            ? childCells(item)
            : {
                label: <EditableText value={item.label} readOnly={locked} label={cellLabelOf('label', item, 'Libellé')} strong onSave={(next) => next && bulk('label')(item, { label: next })} />,
                product: (
                  <EditableSelect
                    value={item.productId ?? null}
                    readOnly={locked}
                    label={cellLabelOf('product', item, 'Produit')}
                    nullable
                    data={offeredProducts(shopping, item.productId).map((product) => ({ value: product.id, label: product.label }))}
                    onSave={(productId) => bulk('product')(item, { productId })}
                  />
                ),
                category: (
                  <CategoryCell
                    value={item.categoryId ?? null}
                    categories={shoppingCategories}
                    readOnly={locked}
                    label={cellLabelOf('category', item, 'Catégorie')}
                    onSave={(categoryId) => bulk('category')(item, { categoryId })}
                  />
                ),
                quantity: (
                  <EditableNumber
                    value={item.quantity ?? null}
                    readOnly={locked}
                    label={cellLabelOf('quantity', item, 'Quantité')}
                    nullable
                    onSave={(quantity) => bulk('quantity')(item, { quantity })}
                  />
                ),
                unit: <UnitCell value={item.unitId ?? null} readOnly={locked} label={cellLabelOf('unit', item, 'Unité')} onSave={(unitId) => bulk('unit')(item, { unitId })} />,
                consumable: (
                  <StateButton {...CONSUMABLE_STATES} value={item.consumable} readOnly={locked} label={cellLabelOf('consumable', item, 'Consommable')} onChange={(consumable) => bulk('consumable')(item, { consumable })} />
                ),
                store: (
                  <StoreCell
                    value={item.storeId ?? null}
                    stores={shopping?.shoppingStores ?? []}
                    readOnly={locked}
                    label={cellLabelOf('store', item, 'Magasin')}
                    onSave={(storeId) => bulk('store')(item, { storeId })}
                  />
                ),
                conservation: (
                  <ConservationCell
                    perishable={item.perishable}
                    storageId={item.storageId ?? null}
                    storages={shopping?.shoppingStorages ?? []}
                    readOnly={locked}
                    label={cellLabelOf('conservation', item, 'Conservation')}
                    onSave={(conservation) => bulk('conservation')(item, conservation)}
                  />
                ),
                people: (
                  <PeopleCell
                    memberIds={item.memberIds}
                    relationIds={item.relationIds}
                    readOnly={locked}
                    label={cellLabelOf('people', item, 'Bénéficiaires')}
                    onSave={(chosen) =>
                      bulk('people')(item, (target) => ({
                        memberIds: applyDiff(target.memberIds, item.memberIds, chosen.memberIds),
                        relationIds: applyDiff(target.relationIds, item.relationIds, chosen.relationIds),
                      }))
                    }
                  />
                ),
                url: (
                  <EditableText
                    link
                    value={item.url ?? null}
                    readOnly={locked}
                    label={cellLabelOf('url', item, 'Lien')}
                    placeholder="https://…"
                    schema={shoppingItemSchema.shape.url}
                    onSave={(url) => bulk('url')(item, { url })}
                  />
                ),
                optional: <StateButton {...OPTIONAL_STATES} value={item.optional} readOnly={locked} label={cellLabelOf('optional', item, 'Facultatif')} onChange={(optional) => bulk('optional')(item, { optional })} />,
                note: <EditableMarkdown value={item.note ?? null} readOnly={locked} label={cellLabelOf('note', item, 'Description')} onSave={(note) => bulk('note')(item, { note })} />,
              }
        }
        actions={(item) => (
          <RowActions
            name={item.label}
            primary={{
              label: 'Commentaires',
              icon: <PlusIcon aria-hidden />,
              onClick: () => openFormPanel(`Commentaires · ${item.label}`, () => <Comments target="LIST_ITEM" id={item.id} readOnly={list.archived} />),
            }}
            items={[
              !locked && {
                label: 'Retirer',
                icon: <TrashIcon aria-hidden />,
                danger: true,
                onClick: () =>
                  confirmDestructive({
                    title: 'Retirer l’élément',
                    risks: `« ${item.label} » sera retiré de la liste, avec ses commentaires. Les listes d’achats et listes à cocher déjà faites le gardent.`,
                    run: () => mutations.removeItems.mutateAsync([item.id]),
                  }),
              },
            ]}
          />
        )}
      />
      <ListsPageSettings />
    </Stack>
  );
}
