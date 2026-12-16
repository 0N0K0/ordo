import { TextInput } from '@mantine/core';
import { shoppingOrderLabel, shoppingOrderSchema, type ShoppingOrderInput } from '@ordo/shared';
import { useNavigate } from 'react-router';
import { shoppingOrderPath } from '../../../app/pages';
import { FormActions } from '../../../components/dialogs/FormActions';
import { formCallbacks } from '../../../components/feedback/form-feedback';
import { DetailLayout, PanelGroup } from '../../../components/panels/DetailLayout';
import { PANEL_GROUPS } from '../../../components/panels/panel-groups';
import { BatchMultiSelect } from '../../../components/inputs/BatchMultiSelect';
import { CreatableSelect } from '../../../components/inputs/CreatableSelect';
import { DateField } from '../../../components/inputs/DateField';
import { itemSelectProps } from '../../../components/items/item-look';
import { itemCreator } from '../../../components/settings/create-settings-item';
import { useAppForm } from '../../../hooks/use-app-form';
import { useFieldSave } from '../../../hooks/use-field-save';
import { parisToday } from '../../../lib/dates';
import { useShoppingData, useShoppingLists, type ShoppingOrder } from '../api';
import { useOrderMutations, useShoppingOrders } from '../api/orders';
import { useStoreItems } from '../hooks/use-settings-items';
import { useTaskContext } from '../../tasks/hooks/use-task-context';
import { ProjectSelect } from '../../tasks/components/task-ui';

/** Values of the form of an order. */
type OrderValues = ShoppingOrderInput & Record<string, unknown>;

/** Fields of an order saved on leaving them, in its panel: its texts. */
const ON_BLUR = ['number', 'url'] as const;

/**
 * Values of the form of an order (a new one: placed today, without store, in the project given; of a list, the items of
 * the list not ordered yet).
 * @param {readonly { id: string, orderId: string | null }[]} listItems Items of its list (none: an order without list).
 * @param {ShoppingOrder} [order] Order, as the cache holds it. Optional.
 * @param {string | null} [projectId] Project of a new order. Optional. Default = none.
 * @returns {OrderValues} Values.
 */
const orderValues = (listItems: readonly { id: string; orderId: string | null }[], order?: ShoppingOrder, projectId: string | null = null): OrderValues => ({
  storeId: order?.storeId ?? null,
  date: order?.date ?? parisToday(),
  number: order?.number ?? null,
  url: order?.url ?? null,
  projectId: order ? (order.projectId ?? null) : projectId,
  itemIds: listItems.filter((item) => (order ? item.orderId === order.id : !item.orderId)).map((item) => item.id),
});

interface OrderFormProps {
  /** List whose items it orders (none: an order of its own items, added on its page). */
  shoppingListId: string | null;
  /** Order edited (none: a new one, its page opened once placed). Optional. */
  order?: ShoppingOrder;
  /** Project a new order is put in at first. Optional. Default = none. */
  projectId?: string | null;
  /** Closes the form. */
  onDone: () => void;
}

/**
 * Fields of an order, laid out by `DetailLayout` under its name read from them (fixed: an order has no label): its store, the day it was placed, its number, the page of the order on the site of the store, and
 * for an order of a list the items of the list it orders. A new one is a form with « Ajouter » (its page opens then); an
 * existing one saves each field as soon as it changes (its project too: its own, never taken from its list), that field only (its texts on leaving them: `useFieldSave`), the
 * order of the cache followed.
 * @param {OrderFormProps} props Component props.
 * @returns {JSX.Element} Form.
 */
export function OrderForm({ shoppingListId, order, projectId = null, onDone }: OrderFormProps) {
  const navigate = useNavigate();
  const { data } = useShoppingData();
  const { data: lists } = useShoppingLists();
  const { data: orders } = useShoppingOrders();
  const { createOrder, updateOrder } = useOrderMutations();
  const stores = useStoreItems();
  const listItems = lists?.find((list) => list.id === shoppingListId)?.items ?? [];
  const current = order && (orders?.find((item) => item.id === order.id) ?? order);
  const { context } = useTaskContext();
  const base = useAppForm<OrderValues>({ initialValues: orderValues(listItems, order, projectId), schema: shoppingOrderSchema });
  const { form, saving } = useFieldSave(base, {
    save: order ? (changes) => updateOrder.mutateAsync({ id: order.id, input: changes }) : null,
    schema: shoppingOrderSchema,
    saved: current && orderValues(listItems, current),
    onBlur: ON_BLUR,
  });
  const values = form.getValues();
  // A new order only: an existing one is saved field by field (Enter saves the text typed).
  const handleSubmit = form.onSubmit((input) =>
    createOrder.mutate(
      { shoppingListId, input },
      formCallbacks(form, 'Commande ajoutée.', ({ id }) => {
        onDone();
        void navigate(shoppingOrderPath(id));
      }),
    ),
  );
  // Its name, read from its fields as they are typed (the same as on its page and its rows).
  const name = shoppingOrderLabel({
    store: data?.shoppingStores.find((store) => store.id === values.storeId)?.label,
    number: values.number,
    shoppingList: lists?.find((list) => list.id === shoppingListId)?.label,
    date: values.date,
  });
  return (
    <form onSubmit={handleSubmit} noValidate>
      <DetailLayout
        title={name}
        saving={order ? saving : undefined}
        project={context && <ProjectSelect context={context} label="Projet" description="Le sien : jamais pris de sa liste d’achats." placeholder="Aucun" clearable {...form.getInputProps('projectId')} />}
        main={
          <>
            <CreatableSelect
              label="Magasin"
              placeholder="Aucun"
              clearable
              searchable
              data-autofocus={order ? undefined : true}
              onCreate={itemCreator('Nouveau magasin', stores)}
              {...itemSelectProps(data?.shoppingStores ?? [], values.storeId, undefined, order?.storeId)}
              {...form.getInputProps('storeId')}
            />
            <TextInput label="Numéro de commande" placeholder="Donné par le magasin" {...form.getInputProps('number')} value={values.number ?? ''} />
            <TextInput label="Lien de la commande" placeholder="https://…" type="url" {...form.getInputProps('url')} value={values.url ?? ''} />
            {shoppingListId && (
              <PanelGroup title={PANEL_GROUPS.contents}>
                <BatchMultiSelect
                  label="Éléments commandés"
                  description="Ceux de la liste d’achats ; un élément d’une autre commande la quitte."
                  data={listItems.map((item) => ({ value: item.id, label: item.label }))}
                  searchable
                  clearable
                  {...form.getInputProps('itemIds')}
                />
              </PanelGroup>
            )}
          </>
        }
        side={
          <PanelGroup title={PANEL_GROUPS.dates}>
            <DateField label="Passée le" required {...form.getInputProps('date')} />
          </PanelGroup>
        }
        footer={!order && <FormActions onCancel={onDone} submitLabel="Ajouter" loading={createOrder.isPending} />}
      />
    </form>
  );
}
