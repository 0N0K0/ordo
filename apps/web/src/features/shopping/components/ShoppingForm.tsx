import { NO_SUGGESTIONS, NO_TARGETS } from '../../../components/markdown/remark-references';
import { FormDescription } from '../../../components/markdown/DescriptionSection';
import { DetailLayout, PanelGroup } from '../../../components/panels/DetailLayout';
import { PANEL_GROUPS } from '../../../components/panels/panel-groups';
import { ArchivedBadge } from '../../../components/feedback/ArchivedBadge';
import { DateField } from '../../../components/inputs/DateField';
import { PeopleField } from './PeopleField';
import { shoppingListClosed, listSourceText, quantityFieldWords } from '../lib/shopping-format';
import { conservationKeeper } from '../lib/conservation';
import { useState } from 'react';
import { itemSelectProps } from '../../../components/items/item-look';
import { LabeledField } from '../../../components/inputs/LabeledField';
import { Anchor, Checkbox, SegmentedControl, Text, TextInput } from '@mantine/core';
import { Link } from 'react-router';
import { missingByStock, type ProductStockInput, SHOPPING_RENEWAL_LABELS, SHOPPING_RENEWALS, shoppingItemSchema, shoppingProductSchema, type ShoppingProductInput, type ShoppingRenewal, type ItemTarget } from '@ordo/shared';
import { ProductStockFields } from './ProductStockFields';
import { useProductStockState, useStockMutations } from '../../stock/api';
import * as fmt from '../../../lib/format';
import { ON_ERROR } from '../../../components/feedback/notify';

import { useAppForm } from '../../../hooks/use-app-form';
import { useFieldSave } from '../../../hooks/use-field-save';
import { formCallbacks } from '../../../components/feedback/form-feedback';
import { useCachedItem } from '../../../api/mutation';

import { shoppingListsKey, shoppingOrdersKey, useShoppingData, useShoppingMutations, type ShoppingItem, type ShoppingList, type ShoppingOrder, type ShoppingProduct } from '../api';
import { AmountInput } from '../../../components/inputs/AmountInput';
import { useTaskContext } from '../../tasks/hooks/use-task-context';
import { Comments } from '../../comments/components/Comments';
import { CreatableSelect } from '../../../components/inputs/CreatableSelect';
import { useStorageItems, useStoreItems } from '../hooks/use-settings-items';
import { itemCreator } from '../../../components/settings/create-settings-item';
import { FormActions } from '../../../components/dialogs/FormActions';
import { QuantityInput } from '../../../components/inputs/QuantityInput';
import { ShoppingCategoryField, UnitField } from './ProductFields';
import { plural } from '../../../lib/text';
import { PAGES } from '../../../app/pages';
import { useActiveWorkspace } from '../../workspaces/api';
import { relationNoun } from '../../../components/people/people-options';
import { optionalNumberProps } from '../../../components/inputs/number-format';

type FormValues = Omit<ShoppingProductInput, 'unitPrice' | 'url' | 'note' | 'unitId' | 'perishable' | 'storageId' | 'expiresAt' | 'renewal' | 'stockThreshold'> & {
  renewal: ShoppingRenewal;
  stockThreshold: number | null;
  perishable: boolean;
  storageId: string | null;
  /** Item of a list: its date (a product has none: its lots have theirs). */
  expiresAt: string | null;
  /** Item of a list: its quantity typed by hand, to buy in place of the computed one (none: the computed one, its lists less the stock). */
  typedQuantity: number | null;
  unitPrice: number | null;
  url: string;
  note: string;
  unitId: string | null;
  memberIds: string[];
  relationIds: string[];
};

export interface ShoppingFormProps {
  /**
   * Product, or item of a list or of an order (`to`: where a new one is added; edited when given). An archived product,
   * the item of a closed or archived list are read only, the product, the item and its list of the cache followed.
   */
  target: { kind: 'product'; product?: ShoppingProduct } | { kind: 'item'; to: ItemTarget; item?: ShoppingItem };
  onDone: () => void;
}

/** Fields of a product or an item saved on leaving them, in its panel: texts and numbers. */
const ON_BLUR = ['label', 'url', 'note', 'typedQuantity', 'unitPrice', 'stockThreshold'] as const;

/**
 * Values of the form of a product or an item, as it is (a new one: empty; a product renewed regularly, « Manque »).
 * @param {ShoppingFormProps['target']} target Product or item.
 * @param {ShoppingProduct | ShoppingItem} [current] Product or item edited, as the cache holds it. Optional.
 * @returns {FormValues} Values.
 */
const shoppingFormValues = (target: ShoppingFormProps['target'], current?: ShoppingProduct | ShoppingItem): FormValues => ({
  label: current?.label ?? '',
  categoryId: current?.categoryId ?? null,
  storeId: current?.storeId ?? null,
  url: current?.url ?? '',
  note: current?.note ?? '',
  typedQuantity: (current && 'typedQuantity' in current ? current.typedQuantity : null) ?? null,
  unitId: current?.unitId ?? null,
  unitPrice: current?.unitPrice ?? null,
  memberIds: current?.memberIds ?? [],
  relationIds: current?.relationIds ?? [],
  perishable: current?.perishable ?? false,
  storageId: current?.storageId ?? null,
  expiresAt: (current && 'expiresAt' in current ? current.expiresAt : null) ?? null,
  renewal: (current as ShoppingProduct | undefined)?.renewal ?? 'REGULAR',
  // A new product is usually added because it is missing.
  missing: target.kind === 'product' ? ((current as ShoppingProduct | undefined)?.missing ?? true) : false,
  stockThreshold: (current as ShoppingProduct | undefined)?.stockThreshold ?? null,
});

/**
 * Input of an item of a list from the values of the form, or from the fields changed (without the fields of a
 * product).
 * @param {V} values Values, or fields changed.
 * @returns {Omit<V, 'missing' | 'renewal' | 'stockThreshold'>} Input.
 */
const itemInput = <V extends Partial<FormValues>>(values: V): Omit<V, 'missing' | 'renewal' | 'stockThreshold'> => {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { missing: _missing, renewal: _renewal, stockThreshold: _stockThreshold, ...input } = values;
  return input;
};

/**
 * Input of a product from the values of the form, or from the fields changed (without the quantity typed by hand and the date
 * of an item).
 * @param {V} values Values, or fields changed.
 * @returns {Omit<V, 'typedQuantity' | 'expiresAt'>} Input.
 */
const productInput = <V extends Partial<FormValues>>(values: V): Omit<V, 'typedQuantity' | 'expiresAt'> => {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { typedQuantity: _typedQuantity, expiresAt: _expiresAt, ...input } = values;
  return input;
};

/** Stock settings of a new product: not followed, used up, not added by itself, no place. */
const NEW_STOCK: ProductStockInput = { stockTracked: false, consumable: true, autoStock: false, stockLocationId: null };

/**
 * Stock settings of a product as the cache holds it.
 * @param {ShoppingProduct} product Product.
 * @returns {ProductStockInput} Settings.
 */
const stockOf = (product: ShoppingProduct): ProductStockInput => ({
  stockTracked: product.stockTracked,
  consumable: product.consumable,
  autoStock: product.autoStock,
  stockLocationId: product.stockLocationId ?? null,
});

/** Choices of how a product is renewed, in their order. */
const RENEWAL_OPTIONS = SHOPPING_RENEWALS.map((value) => ({ value, label: SHOPPING_RENEWAL_LABELS[value] }));

/**
 * Product or item of a list: name, category, store, unit (an item: its quantity typed by hand and its date), unit price, link,
 * description and the people it is for; a product also says how often it is renewed, its stock settings
 * (`ProductStockFields`) and threshold, and is marked missing or not by hand (any product; one renewed regularly,
 * followed in stock and missing by its stock shows it, ticked and locked). A new one is a form with
 * « Ajouter » (its stock settings sent with it); an existing one, its stock settings saved one by one
 * (`setProductStock`), and
 * its panel, saves each field as soon as it changes, that field only (texts and numbers on leaving them,
 * `useFieldSave`), the one of the cache followed (written from the answer of its save). An archived product, an item
 * of a closed or archived list are read only.
 * @param {ShoppingFormProps} props Component props.
 * @returns {JSX.Element} Form.
 */
export function ShoppingForm({ target, onDone }: ShoppingFormProps) {
  const { data } = useShoppingData();
  const mutations = useShoppingMutations();
  const { setProductStock } = useStockMutations();
  const { quantities: inStock, isPending: stockPending } = useProductStockState();
  // Stock settings of a new product, sent with it.
  const [newStock, setNewStock] = useState<ProductStockInput>(NEW_STOCK);
  const stores = useStoreItems();
  const storages = useStorageItems();
  const { context } = useTaskContext();
  const edited = target.kind === 'product' ? target.product : target.item;
  const { perso } = useActiveWorkspace();
  const schema = target.kind === 'product' ? shoppingProductSchema : shoppingItemSchema;
  const base = useAppForm<FormValues>({
    initialValues: shoppingFormValues(target, edited),
    schema,
  });
  // The product, or the item and its list, of the cache, followed (a cell, another tab, the list closed or archived);
  // an item of an order without list, from the orders.
  const shoppingListId = target.kind === 'item' ? (target.item ? target.item.shoppingListId : target.to.shoppingListId) : undefined;
  const cachedList = useCachedItem(
    shoppingListsKey,
    (lists: ShoppingList[]) => lists,
    (list: ShoppingList) => Boolean(shoppingListId) && list.id === shoppingListId,
  );
  const cachedOrderItem = useCachedItem(
    shoppingOrdersKey,
    (orders: ShoppingOrder[]) => orders.flatMap((order) => order.items),
    (item: ShoppingItem) => target.kind === 'item' && !shoppingListId && item.id === target.item?.id,
  );
  const cachedListItem = target.kind === 'item' ? (cachedList?.items.find((item) => item.id === target.item?.id) ?? cachedOrderItem) : undefined;
  const current =
    target.kind === 'product' ? target.product && (data?.shoppingProducts.find((product) => product.id === target.product?.id) ?? target.product) : target.item && (cachedListItem ?? target.item);

  // An archived product, an item of a closed or archived list (elsewhere too, the panel open): read only (its comments too).
  const readOnly = target.kind === 'product' ? Boolean((current as ShoppingProduct | undefined)?.archived) : Boolean(cachedList && (shoppingListClosed(cachedList, context) || cachedList.archived));
  // Its storage mode and date, kept when it is made not perishable, sent again when it is made perishable again.
  const [keepConservation] = useState(() => conservationKeeper({ storageId: edited?.storageId ?? null, expiresAt: (edited && 'expiresAt' in edited ? edited.expiresAt : null) ?? null }));
  const { form, saving, fieldProps, commit } = useFieldSave(base, {
    // The fields changed only (an item has neither « Manque », renewal nor threshold).
    save: edited
      ? // eslint-disable-next-line no-restricted-syntax -- made perishable again, the storage mode and date it had go with it, kept from the values as saved when it was made not perishable (`conservationKeeper`).
        (changes, previous) => {
          const input = keepConservation(changes, previous);
          return target.kind === 'product' ? mutations.updateProduct.mutateAsync({ id: target.product!.id, input: productInput(input) }) : mutations.updateItem.mutateAsync({ id: target.item!.id, input: itemInput(input) });
        }
      : null,
    schema,
    saved: current && shoppingFormValues(target, current),
    onBlur: ON_BLUR,
    readOnly,
  });
  const pending = mutations.createProduct.isPending || mutations.addItem.isPending;

  // A new product or item only: an existing one is saved field by field (Enter saves the text typed).
  const handleSubmit = form.onSubmit((values) => {
    const callbacks = formCallbacks(form, 'Ajouté.', onDone);
    if (target.kind === 'product') {
      mutations.createProduct.mutate({ ...productInput(values), stock: newStock }, callbacks);
      return;
    }
    mutations.addItem.mutate({ target: target.to, input: itemInput(values) }, callbacks);
  });

  const values = form.getValues();
  // The product edited, as the cache holds it, and its stock settings (a new one: those chosen in the form).
  const product = target.kind === 'product' ? (current as ShoppingProduct | undefined) : undefined;
  const stock = product ? stockOf(product) : newStock;
  // Renewed regularly, followed in stock and under its threshold: missing by its stock, whatever its mark by hand (not
  // known while the stock loads).
  const quantityInStock = (product && inStock.get(product.id)) ?? 0;
  const byStock = !stockPending && missingByStock({ renewal: values.renewal, stockTracked: stock.stockTracked, stockThreshold: values.stockThreshold }, quantityInStock);
  return (
    <form onSubmit={handleSubmit} noValidate>
      <DetailLayout
        readOnly={readOnly}
        title={form.getInputProps('label')}
        focusTitle={!edited}
        mentions={product?.archived && <ArchivedBadge />}
        saving={edited && !readOnly ? saving : undefined}
        notes={
          target.kind === 'item' &&
          target.item &&
          target.item.listSources.length > 0 && (
            <Text size="xs" c="dimmed">
              Vient {plural(target.item.listSources.length, 'de la liste', 'des listes')}{' '}
              <Anchor component={Link} to={PAGES.lists.path} size="xs">
                {target.item.listSources.map((source) => listSourceText(source, target.item?.unit ?? null)).join(', ')}
              </Anchor>
              .
            </Text>
          )
        }
        main={
          <>
            <FormDescription field={fieldProps('note')} commit={() => commit(['note'])} targets={context?.targetsFor(null) ?? NO_TARGETS} suggestions={context?.suggestionsFor(null) ?? NO_SUGGESTIONS} readOnly={readOnly} />
            <TextInput label="Lien vers le produit" placeholder="https://…" type="url" {...form.getInputProps('url')} />
          </>
        }
        comments={
          current && (
            <PanelGroup title={PANEL_GROUPS.comments}>
              <Comments target={target.kind === 'product' ? 'SHOPPING_PRODUCT' : 'SHOPPING_ITEM'} id={current.id} title={null} readOnly={readOnly} />
            </PanelGroup>
          )
        }
        side={
          <>
            <PanelGroup title={PANEL_GROUPS.ranking}>
              <ShoppingCategoryField
                current={edited?.categoryId}
                {...form.getInputProps('categoryId')}
                value={values.categoryId ?? null}
                onChange={(categoryId) => form.setFieldValue('categoryId', categoryId)}
              />
              <CreatableSelect
                label="Magasin"
                placeholder="Aucun"
                clearable
                searchable
                onCreate={itemCreator('Nouveau magasin', stores)}
                {...itemSelectProps(data?.shoppingStores ?? [], values.storeId, undefined, edited?.storeId)}
                {...form.getInputProps('storeId')}
              />
            </PanelGroup>
            <PanelGroup title={PANEL_GROUPS.quantity}>
              {target.kind === 'item' &&
                (current && 'purchasedAt' in current && current.purchasedAt ? (
                  // Bought: what was bought, changed in the table of its list (the quantity received).
                  <QuantityInput label="Quantité" readOnly value={current.quantity ?? ''} description={quantityFieldWords(current).description} />
                ) : (
                  <QuantityInput label="Quantité" min={0} allowNegative={false} {...quantityFieldWords(current && 'typedQuantity' in current ? current : undefined)} {...optionalNumberProps(form, 'typedQuantity')} />
                ))}
              <UnitField current={edited?.unitId} {...form.getInputProps('unitId')} value={values.unitId ?? null} />
              <AmountInput label="Prix unitaire estimé" min={0} allowNegative={false} {...optionalNumberProps(form, 'unitPrice')} />
            </PanelGroup>
            <PanelGroup title={PANEL_GROUPS.conservation}>
              <Checkbox
                label="Périssable"
                description={target.kind === 'item' ? 'À conserver d’une certaine façon, jusqu’à une date de péremption.' : 'À conserver d’une certaine façon ; ses lots en stock ont leur date de péremption.'}
                {...form.getInputProps('perishable', { type: 'checkbox' })}
              />
              {values.perishable && (
                <>
                  <CreatableSelect
                    label="Mode de conservation"
                    placeholder="Aucun"
                    clearable
                    searchable
                    onCreate={itemCreator('Nouveau mode de conservation', storages)}
                    {...itemSelectProps(data?.shoppingStorages ?? [], values.storageId, undefined, edited?.storageId)}
                    {...form.getInputProps('storageId')}
                  />
                  {target.kind === 'item' && <DateField label="Date de péremption" placeholder="Aucune" clearable {...form.getInputProps('expiresAt')} />}
                </>
              )}
            </PanelGroup>
            <PanelGroup title={PANEL_GROUPS.beneficiaries}>
              <PeopleField
                form={form}
                label="Bénéficiaires"
                description={`Contributeurs et ${relationNoun(perso, true).toLowerCase()} concernés : la répartition d’un mouvement de trésorerie qui paie la liste d’achats.`}
              />
            </PanelGroup>
            {target.kind === 'product' && (
              <PanelGroup title={PANEL_GROUPS.stock}>
                <LabeledField label="Renouvellement" description="Un produit occasionnel est acheté quand une liste d’achats en demande, ou quand il est marqué « Manque » à la main (jamais selon son stock).">
                  <SegmentedControl data={RENEWAL_OPTIONS} {...form.getInputProps('renewal')} />
                </LabeledField>
                <ProductStockFields
                  value={stock}
                  current={edited ? (edited as ShoppingProduct).stockLocationId : null}
                  onChange={(change) => (product ? setProductStock.mutate({ id: product.id, input: change }, ON_ERROR) : setNewStock((current) => ({ ...current, ...change })))}
                >
                  <QuantityInput
                    label="Seuil de stock"
                    description="Quantité en stock, tous emplacements confondus, sous laquelle il manque (vide : quand il n’y en a plus)."
                    min={0}
                    allowNegative={false}
                    {...optionalNumberProps(form, 'stockThreshold')}
                  />
                </ProductStockFields>
                <Checkbox
                  label="Manque"
                  description={
                    byStock
                      ? `Manque selon son stock (${fmt.quantity({ quantity: quantityInStock, unit: product?.unit })} en stock) : il sera mis sur la prochaine liste d’achats faite des produits en manque.`
                      : 'Il sera mis sur la prochaine liste d’achats faite des produits en manque ; acheté, il ne manque plus.'
                  }
                  {...form.getInputProps('missing', { type: 'checkbox' })}
                  checked={byStock || values.missing}
                  disabled={byStock || readOnly}
                />
                {stock.stockTracked && !byStock && (
                  <Text size="sm" c="dimmed">
                    {fmt.quantity({ quantity: quantityInStock, unit: product?.unit })} en stock.
                  </Text>
                )}
              </PanelGroup>
            )}
          </>
        }
        footer={!edited && <FormActions onCancel={onDone} submitLabel="Ajouter" loading={pending} />}
      />
    </form>
  );
}
