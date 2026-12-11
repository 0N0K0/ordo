import { Checkbox, TextInput } from '@mantine/core';
import { shoppingDeliverySchema, type ShoppingDeliveryInput } from '@ordo/shared';
import { FormActions } from '../../../components/dialogs/FormActions';
import { formCallbacks } from '../../../components/feedback/form-feedback';
import { BatchMultiSelect } from '../../../components/inputs/BatchMultiSelect';
import { formInstant } from '../../../components/inputs/date-fields';
import { DateTimeField } from '../../../components/inputs/DateTimeField';
import { DetailLayout, PanelGroup } from '../../../components/panels/DetailLayout';
import { PANEL_GROUPS } from '../../../components/panels/panel-groups';
import { useAppForm } from '../../../hooks/use-app-form';
import { useFieldSave } from '../../../hooks/use-field-save';
import { EventLocation } from '../../geo/components/EventLocation';
import { useLocationDraft } from '../../geo/hooks/use-location-draft';
import type { ShoppingOrder } from '../api';
import { useOrderMutations, useShoppingOrders, type ShoppingDelivery } from '../api/orders';

/** Values of the form of a delivery. */
type DeliveryValues = ShoppingDeliveryInput & Record<string, unknown>;

/** Fields of a delivery saved on leaving them, in its panel: its texts, its period and its place. */
const ON_BLUR = ['label', 'trackingUrl', 'windowFrom', 'windowTo', 'address', 'lat', 'lon'] as const;

/**
 * Values of the form of a delivery (a new one: the items of the order without delivery).
 * @param {ShoppingOrder} order Order.
 * @param {ShoppingDelivery} [delivery] Delivery, as the cache holds it. Optional.
 * @returns {DeliveryValues} Values.
 */
const deliveryValues = (order: ShoppingOrder, delivery?: ShoppingDelivery): DeliveryValues => ({
  label: delivery?.label ?? null,
  trackingUrl: delivery?.trackingUrl ?? null,
  pickup: delivery?.pickup ?? false,
  windowFrom: delivery?.windowFrom ?? null,
  windowTo: delivery?.windowTo ?? null,
  address: delivery?.address ?? null,
  lat: delivery?.lat ?? null,
  lon: delivery?.lon ?? null,
  itemIds: order.items.filter((item) => (delivery ? item.deliveryId === delivery.id : !item.deliveryId)).map((item) => item.id),
});

/**
 * Delivery of an order, a parcel or a pickup: its name, tracking, when it is expected (from and until an instant),
 * where (on the map), and the items of the order it brings. A new one is a form with « Ajouter »; an existing one saves
 * each field as soon as it changes, that field only (its texts and its period on leaving them, its place once chosen,
 * cleared or left: `useFieldSave`), the delivery of the cache followed (written from the answer of its save).
 * Read only (its order archived, by itself or by its list): its fields shown disabled, nothing saved.
 * @param {{ order: ShoppingOrder, delivery?: ShoppingDelivery, readOnly?: boolean, onDone: () => void }} props Order, delivery edited (none: a new one), read only (optional, default false), and what follows.
 * @returns {JSX.Element} Form.
 */
export function DeliveryForm({ order, delivery, readOnly = false, onDone }: { order: ShoppingOrder; delivery?: ShoppingDelivery; readOnly?: boolean; onDone: () => void }) {
  const { createDelivery, updateDelivery } = useOrderMutations();
  const { data: orders } = useShoppingOrders();
  const currentOrder = orders?.find((item) => item.id === order.id) ?? order;
  const current = delivery && (currentOrder.deliveries.find((item) => item.id === delivery.id) ?? delivery);
  const base = useAppForm<DeliveryValues>({ initialValues: deliveryValues(order, delivery), schema: shoppingDeliverySchema });
  const { form, saving, commit } = useFieldSave(base, {
    save: delivery ? (changes) => updateDelivery.mutateAsync({ id: delivery.id, input: changes }) : null,
    schema: shoppingDeliverySchema,
    saved: current && deliveryValues(currentOrder, current),
    onBlur: ON_BLUR,
    readOnly,
  });
  const values = form.getValues();
  // Put in the form once chosen, cleared or left (as every place), then saved at once for an existing delivery.
  // A delivery names its place `address`, `lat`, `lon`.
  const place = useLocationDraft({ location: values.address, locationLat: values.lat, locationLon: values.lon }, ({ location, locationLat, locationLon }) => {
    if (readOnly) return;
    form.setValues({ address: location, lat: locationLat, lon: locationLon });
    commit(['address', 'lat', 'lon']);
  });
  // A new delivery only: an existing one is saved field by field (Enter saves the text typed).
  const handleSubmit = form.onSubmit((input) => {
    if (!readOnly) createDelivery.mutate({ orderId: order.id, input }, formCallbacks(form, 'Livraison ajoutée.', onDone));
  });
  return (
    <form onSubmit={handleSubmit} noValidate>
      <DetailLayout
        readOnly={readOnly}
        title={{
          required: false,
          placeholder: 'Colis 1, Drive, Pharmacie…',
          value: values.label ?? '',
          onChange: (event) => form.setFieldValue('label', event.currentTarget.value || null),
          onBlur: () => commit(['label']),
          error: form.errors.label,
        }}
        focusTitle={!delivery}
        saving={delivery && !readOnly ? saving : undefined}
        main={
          <>
            <TextInput
              label="Suivi de livraison"
              placeholder="https://…"
              type="url"
              value={values.trackingUrl ?? ''}
              onChange={(event) => form.setFieldValue('trackingUrl', event.currentTarget.value || null)}
              onBlur={() => commit(['trackingUrl'])}
              error={form.errors.trackingUrl}
            />
            <PanelGroup title={PANEL_GROUPS.contents}>
              <BatchMultiSelect label="Éléments de la livraison" data={currentOrder.items.map((item) => ({ value: item.id, label: item.label }))} searchable clearable {...form.getInputProps('itemIds')} />
            </PanelGroup>
          </>
        }
        side={
          <>
            <PanelGroup title={PANEL_GROUPS.dates}>
              <Checkbox label="À retirer" description="Point relais, drive, retrait en magasin, consigne… plutôt que livré." {...form.getInputProps('pickup', { type: 'checkbox' })} />
              <DateTimeField label={values.pickup ? 'À retirer à partir du' : 'Attendue à partir du'} clearable {...formInstant(form, 'windowFrom')} />
              <DateTimeField label={values.pickup ? 'À retirer avant le' : 'Attendue au plus tard le'} clearable defaultTimeValue="23:59" {...formInstant(form, 'windowTo')} />
            </PanelGroup>
            <PanelGroup title={PANEL_GROUPS.place}>
              <EventLocation
                label={values.pickup ? 'Lieu de retrait' : 'Lieu de livraison'}
                placeholder="Adresse ou lieu enregistré"
                value={place.value}
                onChange={place.onChange}
                onBlur={place.leave}
              />
            </PanelGroup>
          </>
        }
        footer={!delivery && !readOnly && <FormActions onCancel={onDone} submitLabel="Ajouter" loading={createDelivery.isPending} />}
      />
    </form>
  );
}
