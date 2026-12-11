import { StateButton } from '../../../components/data-table/cells/StateButton';
import { DetailNotFound } from '../../../components/feedback/DetailNotFound';
import { formCallbacks } from '../../../components/feedback/form-feedback';
import { useAppForm } from '../../../hooks/use-app-form';
import { useFieldSave } from '../../../hooks/use-field-save';
import { SaveStatus } from '../../../components/feedback/SaveStatus';
import { listSelectProps } from '../../../components/items/item-look';

import { PAGES, sheetPath } from '../../../app/pages';
import { optionalNumberProps } from '../../../components/inputs/number-format';
import { NumberInput, Paper, SimpleGrid, Stack, Text, Textarea } from '@mantine/core';
import { BatchMultiSelect } from '../../../components/inputs/BatchMultiSelect';
import { BasketIcon, ClipboardTextIcon, CookingPotIcon, ListPlusIcon, PlusIcon, TrashIcon } from '@phosphor-icons/react';
import { SheetToShoppingList } from '../components/SheetToShoppingList';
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
import { sheetsKey, useSheet, useSheetCategories, useSheetMutations, useSheets, type SheetDetail, type SheetDetailItem } from '../api';
import { SheetPicker } from '../components/SheetPicker';
import { SheetName } from '../components/SheetName';
import { archiveEntry } from '../../../components/actions/archive-entries';
import { useSetArchived } from '../../../hooks/use-set-archived';
import { ArchivedBadge } from '../../../components/feedback/ArchivedBadge';
import { itemGroupFields, sheetInput } from '../lib/sheet-format';
import { AddRowField } from '../../../components/data-table/cells/AddRowField';
import type { RowGroup } from '../../../components/data-table/table/table-engine';
import { SheetsPageSettings } from '../components/SheetsSettings';
import { useSheetItemColumns } from '../hooks/use-sheet-columns';
import { CONSUMABLE_STATES } from '../../shopping/lib/product-columns';
import { OPTIONAL_STATES } from '../../shopping/lib/shopping-columns';
import { deleteRowsAction, duplicateRowsAction, rowMenuEntry } from '../../../components/data-table/selection/selection-actions';
import { selectedLabel } from '../../../components/data-table/selection/selection-label';
import { CategoryCell, ConservationCell, PeopleCell, StoreCell, UnitCell } from '../../shopping/components/shopping-cells';
import { firstIssue, newSheetMultiplierSchema, SHEET_MULTIPLIER_MIN, SHEET_PORTIONS_MAX, sheetItemSchema, sheetSchema, sheetWouldLoop, shoppingItemSchema, type SheetInput, type SheetItemInput } from '@ordo/shared';
import { SheetUseForm } from '../components/SheetUseForm';
import { countOf, plural, sameName } from '../../../lib/text';
import { FormActions } from '../../../components/dialogs/FormActions';
import { DetailHeader } from '../../../components/page/DetailHeader';
import { SavedCountdownsField } from '../../countdowns/components/SavedCountdownsField';
import { useCountdownMenuEntries } from '../../countdowns/hooks/use-saved-countdowns';
import { sheetCountdownItem } from '../lib/sheet-countdowns';
import { deleteSheetsAction } from '../lib/delete-sheets';
import { LabelField } from '../../../components/inputs/LabelField';
import { ColorField } from '../../../components/inputs/ColorField';
import { IconField } from '../../../components/inputs/IconField';
import { formIconProps } from '../../../components/inputs/icon-field';
import { offeredProducts } from '../../shopping/lib/shopping-format';

type ItemChange = Partial<Omit<SheetItemInput, 'id'>>;

/**
 * Products added to a sheet at once.
 * @param {{ sheetId: string, onDone: () => void }} props Sheet, and what follows.
 * @returns {JSX.Element} Form.
 */
function SheetProductsForm({ sheetId, onDone }: { sheetId: string; onDone: () => void }) {
  const { data } = useShoppingData();
  const { addProducts } = useSheetMutations();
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
            { sheetId, productIds: ids },
            formCallbacks(null, (count) => `${countOf(count, 'élément')} ${plural(count, 'ajouté')}.`, onDone),
          )
        }
      />
    </Stack>
  );
}

/** Values of the fields of a sheet: its fields, its color as typed ('' for none), and the image chosen or removed. */
type SheetValues = Omit<SheetInput, 'color'> & { color: string; icon: File | null; removeIcon: boolean } & Record<string, unknown>;

/**
 * Fields of a sheet as the form holds them (no image chosen).
 * @param {SheetDetail} sheet Sheet.
 * @returns {SheetValues} Values.
 */
const sheetValues = (sheet: SheetDetail): SheetValues => ({ ...sheetInput(sheet, {}), color: sheet.color ?? '', icon: null, removeIcon: false });

/**
 * Name, project, categories, portions, color, image and note of a sheet, each saved as soon as it changes, that field only (the texts on
 * leaving them, `useFieldSave`, `SaveStatus`), the sheet given back written in the cache and followed; read only when
 * it is archived. Its saved timers
 * (« Minuteurs », saved on their own).
 * @param {{ sheet: SheetDetail }} props Sheet.
 * @returns {JSX.Element} Fields.
 */
function SheetFields({ sheet }: { sheet: SheetDetail }) {
  const { update } = useSheetMutations();
  const { data: categories } = useSheetCategories();
  const { context } = useTaskContext();
  const base = useAppForm<SheetValues>({ initialValues: sheetValues(sheet), schema: sheetSchema });
  const { form, saving, commitProps } = useFieldSave(base, {
    save: (changes) =>
      update.mutateAsync({
        id: sheet.id,
        input: { ...changes, ...(changes.note !== undefined && { note: changes.note || null }), ...(changes.color !== undefined && { color: changes.color || null }) },
      }),
    schema: sheetSchema,
    saved: sheetValues(sheet),
    onBlur: ['label', 'note', 'color', 'portions'],
    readOnly: sheet.archived,
  });
  return (
    <Paper withBorder radius="md" p="md">
      <form noValidate onSubmit={form.onSubmit(() => undefined)}>
        <Stack gap="sm">
          {!sheet.archived && <SaveStatus saving={saving} />}
          <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="sm">
            <LabelField sticky={false} readOnly={sheet.archived} {...form.getInputProps('label')} />
            {context && (
              <ProjectSelect
                context={context}
                label="Projet"
                placeholder="Aucun : liste de l’espace"
                clearable={!sheet.archived}
                readOnly={sheet.archived}
                {...form.getInputProps('projectId')}
                onChange={(projectId) => form.setFieldValue('projectId', projectId || null)}
              />
            )}
            <BatchMultiSelect
              label="Catégories"
              placeholder={form.values.categoryIds.length ? undefined : 'Aucune'}
              searchable
              readOnly={sheet.archived}
              {...listSelectProps(categories ?? [], undefined, sheet.categoryIds)}
              {...form.getInputProps('categoryIds')}
            />
          </SimpleGrid>
          <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="sm">
            <NumberInput
              label="Portions"
              description="Pour combien elle est faite : demandée pour 6, une liste pour 4 compte 1,5 fois."
              placeholder="Aucune"
              allowDecimal={false}
              allowNegative={false}
              min={1}
              max={SHEET_PORTIONS_MAX}
              readOnly={sheet.archived}
              {...optionalNumberProps(form, 'portions')}
            />
            <ColorField placeholder="Aucune" readOnly={sheet.archived} {...commitProps('color')} />
            {!sheet.archived && <IconField {...formIconProps(form, 'icon', 'removeIcon')} currentUrl={sheet.iconUrl ?? null} name={form.values.label} color={form.values.color || null} />}
          </SimpleGrid>
          <Textarea label="Note" autosize minRows={1} maxRows={8} readOnly={sheet.archived} {...form.getInputProps('note')} value={form.values.note ?? ''} />
          <SavedCountdownsField target="SHEET" id={sheet.id} value={sheet.savedCountdownIds} invalidate={[sheetsKey]} readOnly={sheet.archived} />
        </Stack>
      </form>
    </Paper>
  );
}

/**
 * Page of a sheet: its fields, and its items in a table like every other (each field changed in place, and in bulk;
 * their comments); items added by their label, or from the products. Archived, it is read only (« Restaurer »,
 * « Supprimer »).
 * @returns {JSX.Element} Page.
 */
export function SheetPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data: sheet, isPending } = useSheet(id);
  const { data: shopping } = useShoppingData();
  const { data: sheets } = useSheets();
  const mutations = useSheetMutations();
  const setArchived = useSetArchived('SHEET', [sheetsKey]);
  const countdownEntries = useCountdownMenuEntries();
  // Not archived (as on a list; the current one kept in its cell).
  const offered = offeredProducts(shopping);
  const shoppingCategories = shopping?.shoppingCategories ?? [];
  const columns = useSheetItemColumns(sheet);
  const view = useDataView({ tableKey: 'sheet-items', getKey: (item) => item.id, columns, rows: sheet?.items ?? [], title: sheet?.label ?? 'Liste' });
  const cellLabelOf = bulkCellLabels(view, (item) => item.label);
  const bulk = bulkSaver<SheetDetailItem, ItemChange>(
    view,
    // A line that is a sheet has none of these fields (its multiplier is saved on its own).
    (item, change) => !sheet?.archived && !item.childSheetId && Object.keys(change).length > 0 && mutations.updateItem.mutate({ id: item.id, input: change }, ON_ERROR),
  );

  if (isPending) return <DetailSkeleton />;
  if (!sheet) return <DetailNotFound what="Cette liste" feminine backTo={PAGES.sheets.path} backLabel={PAGES.sheets.label} />;

  const locked = sheet.archived;
  const sheetById = new Map((sheets ?? []).map((other) => [other.id, other]));
  /**
   * Sheets a sheet contains (its lines that are sheets), as the lists of sheets hold them.
   * @param {string} id Sheet.
   * @returns {string[]} Sheets contained.
   */
  const childrenOf = (id: string): string[] => (sheetById.get(id)?.items ?? []).flatMap((line) => (line.childSheetId ? [line.childSheetId] : []));
  const remove = rowMenuEntry(deleteSheetsAction([sheet], (row) => mutations.remove.mutateAsync(row.id).then(() => navigate(PAGES.sheets.path))));

  /**
   * Row adding an item by its label, at the end of the table or of a group (the item takes the value of its group); a
   * label that is a product becomes it (its category and unit with it). None while archived.
   * @param {RowGroup<SheetDetailItem> | null} group Group it adds to (null: the table).
   * @returns {ReactNode} Add row, or nothing.
   */
  const addRow = (group: RowGroup<SheetDetailItem> | null): ReactNode => {
    const fields = group && view.groupColumn ? itemGroupFields(view.groupColumn.id, group.key) : {};
    if (locked || !fields) return null;
    return (
      <AddRowField
        label="Ajouter un élément"
        where={`dans ${group?.label ?? 'la liste'}`}
        schema={sheetItemSchema.shape.label}
        onCreate={(text) => {
          const product = offered.find((other) => sameName(other.label, text));
          return mutations.addItem.mutateAsync({
            sheetId: sheet.id,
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
   * Cells of a line that is a sheet: its name (a link to it, its avatar) and its multiplier, changed in place; it has
   * none of the other fields.
   * @param {SheetDetailItem} item Line.
   * @returns {Record<string, ReactNode>} Cells.
   */
  const childCells = (item: SheetDetailItem): Record<string, ReactNode> => {
    const child = sheetById.get(item.childSheetId!);
    return {
      label: child ? <SheetName sheet={child} /> : <Text size="sm">{item.label}</Text>,
      product: null,
      category: null,
      quantity: (
        <EditableNumber
          value={item.multiplier ?? 1}
          readOnly={locked}
          label={cellLabelOf('quantity', item, 'Multiplicateur')}
          decimals={2}
          suffix="fois"
          min={SHEET_MULTIPLIER_MIN}
          max={999}
          validate={(value) => firstIssue(newSheetMultiplierSchema, value)}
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
        back={{ to: PAGES.sheets.path, label: PAGES.sheets.label }}
        page={<PageHeader title={PAGES.sheets.label} />}
        title={sheet.label}
        badges={sheet.archived && <ArchivedBadge feminine />}
        subtitle={
          <Text size="sm" c="dimmed">
            {`${countOf(sheet.items.length, 'élément')}${sheet.usedBy ? ` · rattachée à ${countOf(sheet.usedBy, 'routine')}, ${plural(sheet.usedBy, 'évènement')} ou ${plural(sheet.usedBy, 'tâche')}` : ''}${sheet.containedBy ? ` · contenue dans ${countOf(sheet.containedBy, 'liste')}` : ''}`}
          </Text>
        }
        actions={
          !sheet.archived && (
            <ActionButton
              priority="secondary"
              icon={<CookingPotIcon aria-hidden />}
              onClick={() => openFormPanel(`Utiliser « ${sheet.label} »`, (close) => <SheetUseForm sheetId={sheet.id} label={sheet.label} portions={sheet.portions} onDone={close} />)}
            >
              Utiliser cette liste
            </ActionButton>
          )
        }
        menu={{
          name: sheet.label,
          items: [
            // Saved at once, then its page opens.
            !sheet.archived &&
              rowMenuEntry(duplicateRowsAction([sheet], { duplicate: (source) => mutations.duplicate.mutateAsync(source.id), done: 'Liste dupliquée.', open: (copy) => void navigate(sheetPath(copy)) })),
            !sheet.archived && {
              label: 'Ajouter à une liste d’achats…',
              icon: <BasketIcon aria-hidden />,
              onClick: () => openFormPanel(`Ajouter « ${sheet.label} » à une liste d’achats`, (close) => <SheetToShoppingList sheet={sheet} onDone={close} />),
            },
            archiveEntry({ archived: sheet.archived, type: 'Liste', label: sheet.label, feminine: true }, setArchived, sheet.id),
            remove,
            // « Lancer » its saved timers.
            ...(sheet.archived ? [] : countdownEntries(sheet, sheetCountdownItem(sheet))),
          ],
        }}
      />
      <SheetFields key={sheet.id} sheet={sheet} />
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
                onClick={() => openFormPanel('Ajouter des produits', (close) => <SheetProductsForm sheetId={sheet.id} onDone={close} />)}
              >
                Depuis les produits
              </ActionButton>
              <ActionButton
                icon={<ClipboardTextIcon aria-hidden />}
                priority="secondary"
                disabled={locked}
                onClick={() =>
                  openFormPanel('Ajouter une liste', (close) => (
                    <SheetPicker
                      description="Ses éléments comptent dans cette liste, multipliés : la changer change cette liste ; les listes d’achats et listes à cocher déjà faites gardent leur copie."
                      offered={(other) => !sheetWouldLoop(childrenOf, sheet.id, other.id)}
                      withPortions={false}
                      onAdd={(childSheetId, multiplier) => mutations.addChild.mutateAsync({ sheetId: sheet.id, childSheetId, multiplier })}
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
            action={addRow(null)}
          />
        }
        addRow={locked ? undefined : addRow}
        getKey={(item) => item.id}
        cells={(item) =>
          item.childSheetId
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
                    decimals={3}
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
              onClick: () => openFormPanel(`Commentaires · ${item.label}`, () => <Comments target="SHEET_ITEM" id={item.id} readOnly={sheet.archived} />),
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
      <SheetsPageSettings />
    </Stack>
  );
}
