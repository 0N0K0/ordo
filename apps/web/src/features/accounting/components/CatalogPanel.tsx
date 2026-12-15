import { FormDescription } from '../../../components/markdown/DescriptionSection';
import { NO_SUGGESTIONS, NO_TARGETS } from '../../../components/markdown/remark-references';
import { ActionButton } from '../../../components/actions/ActionButton';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { TableSkeleton } from '../../../components/feedback/Skeletons';

import { openFormPanel } from '../../../components/panels/panels';
import { Group, SegmentedControl, Select, Text } from '@mantine/core';
import { ACCOUNTING_UNITS, catalogItemSchema, UNIT_LABELS, type CatalogItemInput } from '@ordo/shared';
import { PackageIcon, PencilSimpleIcon, PlusIcon } from '@phosphor-icons/react';
import { ArchivedBadge } from '../../../components/feedback/ArchivedBadge';
import { archiveEntry } from '../../../components/actions/archive-entries';
import { useArchivedToggle } from '../../../hooks/use-archived-toggle';
import { useSetArchived } from '../../../hooks/use-set-archived';
import { ShowArchivedSwitch } from '../../../components/filters/ShowArchivedSwitch';
import { accountingQueryKey } from '../api';
import { DataTable } from '../../../components/data-table/table/DataTable';
import { bulkCellLabels, bulkSaver } from '../../../components/data-table/selection/bulk-edit';
import { EditableNumber, EditableSelect, EditableText } from '../../../components/data-table/cells/EditableCells';
import { useDataView } from '../../../components/data-table/views/use-data-view';
import { RowActions } from '../../../components/data-table/cells/RowActions';
import { useAppForm } from '../../../hooks/use-app-form';
import { useFieldSave } from '../../../hooks/use-field-save';
import { formCallbacks } from '../../../components/feedback/form-feedback';
import { ON_ERROR } from '../../../components/feedback/notify';
import { useCompanyProfile } from '../api';
import { useCatalogItems, useCatalogMutations, type CatalogItem } from '../api/catalog';
import { AmountInput } from '../../../components/inputs/AmountInput';
import { Comments } from '../../comments/components/Comments';
import { useCommentCounts } from '../../comments/api';
import { archiveItemsAction, deleteItemsAction, rowLabel, rowMenuEntry } from '../../../components/data-table/selection/selection-actions';
import { selectedLabel } from '../../../components/data-table/selection/selection-label';
import { FormActions } from '../../../components/dialogs/FormActions';
import { vatRateOptions } from '../lib/labels';
import { CATALOG_KINDS, catalogColumns } from './accounting-columns';
import { ChipChoiceCell } from '../../../components/data-table/cells/ChipChoiceCell';
import { stateOf } from '../../../components/data-table/table/state-column';
import { ItemBadge } from '../../../components/items/ItemBadge';
import { DetailLayout, PanelGroup } from '../../../components/panels/DetailLayout';
import { PANEL_GROUPS } from '../../../components/panels/panel-groups';

/** Values of the form of a catalogue item. */
type CatalogValues = CatalogItemInput & Record<string, unknown>;

/**
 * Values of a catalogue item, as it is (a new one: a service by the hour, at the VAT of the company).
 * @param {CatalogItem} [item] Item, as the cache holds it. Optional.
 * @param {boolean} [vatApplicable] VAT applies to the company (a new item: 20 %, else 0). Optional.
 * @returns {CatalogValues} Values.
 */
const catalogValues = (item?: CatalogItem, vatApplicable?: boolean): CatalogValues => ({
  kind: (item?.kind as CatalogItemInput['kind']) ?? 'ITEM',
  label: item?.label ?? '',
  description: item?.description ?? '',
  unit: item?.unit ?? 'HOUR',
  unitPrice: item?.unitPrice ?? 0,
  vatRate: item?.vatRate ?? (vatApplicable === false ? 0 : 20),
});

/**
 * Catalogue item form: kind, label, description, unit, price, VAT. A new item is a form with « Ajouter »; an existing
 * one, its panel, saves each field as soon as it changes, that field only (texts and the price on leaving them,
 * `useFieldSave`), the one of the cache followed; archived, it is read only. Laid out by `DetailLayout`: its label in
 * the header; its kind and description in the main column, then its comments; the group « Quantité et prix » (unit,
 * price, VAT) on the side.
 * @param {{ item?: CatalogItem, onDone: () => void }} props Item to edit (none: new item) and close callback.
 * @returns {JSX.Element} Form.
 */
function CatalogItemForm({ item, onDone }: { item?: CatalogItem; onDone: () => void }) {
  const { data: company } = useCompanyProfile();
  const { data: items } = useCatalogItems();
  const { create, update } = useCatalogMutations();
  const base = useAppForm<CatalogValues>({ initialValues: catalogValues(item, company?.vatApplicable), schema: catalogItemSchema });
  const current = item && (items?.find((candidate) => candidate.id === item.id) ?? item);
  const readOnly = Boolean(current?.archived);
  const { form, saving, fieldProps, commit } = useFieldSave(base, {
    // The fields changed, raw: the API validates (and trims) them.
    save: item ? (changes) => update.mutateAsync({ id: item.id, input: changes }) : null,
    schema: catalogItemSchema,
    saved: current && catalogValues(current),
    onBlur: ['label', 'description', 'unitPrice'],
    readOnly,
  });
  const disbursement = form.values.kind === 'DISBURSEMENT';
  return (
    // A new item only: an existing one is saved field by field (Enter saves the text typed).
    <form noValidate onSubmit={form.onSubmit(() => create.mutate(form.values, formCallbacks(form, 'Article ajouté au catalogue.', onDone)))}>
      <DetailLayout
        title={form.getInputProps('label')}
        focusTitle={!item}
        readOnly={readOnly}
        saving={item && !readOnly ? saving : undefined}
        main={
          <>
            <SegmentedControl
              data={CATALOG_KINDS.map(({ id, label }) => ({ value: id, label }))}
              {...form.getInputProps('kind')}
              onChange={(kind) => form.setValues({ kind: kind as CatalogItemInput['kind'], ...(kind === 'DISBURSEMENT' && { vatRate: 0, unit: 'FLAT' }) })}
            />
            <FormDescription field={fieldProps('description')} commit={() => commit(['description'])} targets={NO_TARGETS} suggestions={NO_SUGGESTIONS} readOnly={readOnly} minRows={2} />
          </>
        }
        comments={
          item && (
            <PanelGroup title={PANEL_GROUPS.comments}>
              <Comments target="CATALOG_ITEM" id={item.id} title={null} readOnly={readOnly} />
            </PanelGroup>
          )
        }
        side={
          <PanelGroup title={PANEL_GROUPS.quantity}>
            <Select label="Unité" allowDeselect={false} data={ACCOUNTING_UNITS.map((unit) => ({ value: unit, label: UNIT_LABELS[unit].label }))} {...form.getInputProps('unit')} />
            <AmountInput label="Prix unitaire HT" {...form.getInputProps('unitPrice')} />
            {!disbursement && (
              <Select
                label="TVA"
                allowDeselect={false}
                data={vatRateOptions(form.values.vatRate)}
                value={String(form.values.vatRate)}
                onChange={(rate) => rate !== null && form.setFieldValue('vatRate', Number(rate))}
                error={form.errors.vatRate}
              />
            )}
          </PanelGroup>
        }
        footer={!item && <FormActions onCancel={onDone} submitLabel="Ajouter" loading={create.isPending} />}
      />
    </form>
  );
}

/**
 * Catalogue of products and services: default label, unit, price and VAT of the lines, added, edited,
 * archived (not offered any more, read only; hidden until « Afficher les archivés ») or restored, or deleted.
 * @returns {JSX.Element} Panel.
 */
export function CatalogPanel() {
  const { data: items, isPending } = useCatalogItems();
  const { remove, update } = useCatalogMutations();
  const setArchived = useSetArchived('CATALOG_ITEM', [accountingQueryKey]);

  /**
   * Saves a field of an item changed in its cell, that field only.
   * @param {CatalogItem} item Item.
   * @param {Partial<CatalogItemInput>} change Change.
   * @returns {void}
   */
  const saveItem = (item: CatalogItem, change: Partial<CatalogItemInput>) => update.mutate({ id: item.id, input: change }, ON_ERROR);
  const itemComments = useCommentCounts(
    'CATALOG_ITEM',
    (items ?? []).map((item) => item.id),
  );
  const { shown, toggle: archivedToggle } = useArchivedToggle(items ?? []);
  const view = useDataView({
    tableKey: 'catalog',
    getKey: (item) => item.id,
    columns: catalogColumns(itemComments),
    rows: shown,
    title: 'Catalogue',
  });
  // An archived item is read only (restored by « Restaurer » in its menu).
  const cellLabelOf = bulkCellLabels(view, (item: CatalogItem) => item.label);
  const bulk = bulkSaver(view, (item: CatalogItem, change: Partial<CatalogItemInput>) => !item.archived && saveItem(item, change));

  /**
   * Opens the item form.
   * @param {CatalogItem} [item] Item to edit. Optional.
   * @returns {void}
   */
  const openForm = (item?: CatalogItem) => {
    openFormPanel(item ? 'Modifier l’article' : 'Nouvel article', (close) => <CatalogItemForm item={item} onDone={close} />);
  };

  /**
   * « Supprimer » of items of the catalogue, on a row as on a selection.
   * @param {CatalogItem[]} rows Items.
   * @param {() => void} [clear] Clears the selection once done. Optional.
   * @returns {SelectionAction} Action.
   */
  const deleteItems = (rows: CatalogItem[], clear?: () => void) =>
    deleteItemsAction(rows, {
      noun: 'article',
      the: 'l’article',
      label: rowLabel,
      risks: (subject, one) =>
        `${subject} ${one ? 'sera supprimé' : 'seront supprimés'} du catalogue. Les documents qui ${one ? 'l’utilisent' : 'les utilisent'} gardent leurs lignes. Pour seulement ne plus ${one ? 'le' : 'les'} proposer, ${one ? 'archivez-le' : 'archivez-les'}.`,
      remove: (item) => remove.mutateAsync(item.id),
      clear,
    });

  if (isPending) return <TableSkeleton rows={4} />;

  return (
    <DataTable
      framed
      view={view}
      selectionLabel={(count) => selectedLabel(count, ['article', 'articles'], false)}
      selectionActions={(rows, clear) => [archiveItemsAction(rows, setArchived, { noun: 'article', clear }), deleteItems(rows, clear)]}
      bar={{
        searchLabel: 'Rechercher un article',
        actions: (
          <Group gap="md">
            <ShowArchivedSwitch {...archivedToggle} />
            <ActionButton icon={<PlusIcon aria-hidden />} onClick={() => openForm()}>
              Nouvel article
            </ActionButton>
          </Group>
        ),
      }}
      empty={
        <EmptyState
          icon={<PackageIcon aria-hidden />}
          message="Catalogue vide. Ajoutez vos prestations (journée, heure, forfait…) avec leur prix et leur TVA : vous les ajouterez aux documents en un clic."
        />
      }
      verticalSpacing="xs"
      getKey={(item) => item.id}
      isArchived={(item) => item.archived}
      cells={(item) => ({
        label: (
          <>
            <Group gap={6} wrap="nowrap">
              <EditableText value={item.label} label={cellLabelOf('label', item, 'Libellé')} strong readOnly={item.archived} onSave={(label) => label && bulk('label')(item, { label })} />
              {item.archived && <ArchivedBadge size="xs" />}
              {item.kind === 'DISBURSEMENT' && <ItemBadge size="xs" style={{ flex: 'none' }} item={stateOf(CATALOG_KINDS, 'DISBURSEMENT')} />}
            </Group>
            {item.description && (
              <Text size="xs" c="dimmed" lineClamp={1}>
                {item.description}
              </Text>
            )}
          </>
        ),
        kind: (
          <ChipChoiceCell
            value={item.kind === 'DISBURSEMENT' ? 'DISBURSEMENT' : 'ITEM'}
            items={CATALOG_KINDS}
            label={cellLabelOf('kind', item, 'Nature')}
            readOnly={item.archived}
            onChoose={(kind) => kind && bulk('kind')(item, { kind: kind as CatalogItemInput['kind'] })}
          />
        ),
        unit: (
          <EditableSelect
            value={item.unit}
            label={cellLabelOf('unit', item, 'Unité')}
            readOnly={item.archived}
            data={ACCOUNTING_UNITS.map((unit) => ({ value: unit, label: UNIT_LABELS[unit].label }))}
            onSave={(unit) => unit && bulk('unit')(item, { unit: unit as CatalogItemInput['unit'] })}
          />
        ),
        price: (
          <EditableNumber
            amount
            value={item.unitPrice}
            label={cellLabelOf('price', item, 'Prix HT')}
            readOnly={item.archived}
            signed={item.kind === 'DISBURSEMENT'}
            onSave={(unitPrice) => unitPrice !== null && bulk('price')(item, { unitPrice })}
          />
        ),
        vat:
          item.kind === 'DISBURSEMENT' ? (
            '—'
          ) : (
            <EditableSelect
              value={String(item.vatRate)}
              label={cellLabelOf('vat', item, 'TVA')}
              readOnly={item.archived}
              data={vatRateOptions(item.vatRate)}
              onSave={(rate) => rate && bulk('vat')(item, (target) => (target.kind === 'DISBURSEMENT' ? {} : { vatRate: Number(rate) }))}
            />
          ),
      })}
      actions={(item) => (
        <RowActions
          name={item.label}
          primary={!item.archived && { label: 'Modifier', icon: <PencilSimpleIcon aria-hidden />, onClick: () => openForm(item) }}
          items={[archiveEntry({ archived: item.archived, type: 'Article', label: item.label }, setArchived, item.id), rowMenuEntry(deleteItems([item]))]}
        />
      )}
    />
  );
}
