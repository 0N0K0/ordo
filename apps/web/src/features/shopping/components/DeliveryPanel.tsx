import { Text } from '@mantine/core';
import { ListSkeleton } from '../../../components/feedback/Skeletons';
import { useShoppingLists } from '../api';
import { useShoppingOrders } from '../api/orders';
import { orderArchived } from '../lib/order-format';
import { DELIVERY_NOT_FOUND } from '../lib/delivery-format';
import { DeliveryForm } from './DeliveryForm';

/**
 * A delivery of an order in its panel (`openDeliveryForm`), read from the orders (loaded when opened from elsewhere:
 * the agenda, « Ma journée »): a skeleton while they load, « Livraison introuvable. » when it (or its order) was
 * deleted since; read only once its order is archived (by itself or by its list: `orderArchived`).
 * @param {{ orderId: string, deliveryId?: string, onDone: () => void }} props Order, delivery (none: a new one), closing.
 * @returns {JSX.Element} Panel content.
 */
export function DeliveryPanel({ orderId, deliveryId, onDone }: { orderId: string; deliveryId?: string; onDone: () => void }) {
  const { data: orders, isPending } = useShoppingOrders();
  const { data: lists, isPending: listsPending } = useShoppingLists();
  if (isPending || listsPending) return <ListSkeleton items={4} />;
  const order = orders?.find((item) => item.id === orderId);
  const delivery = deliveryId ? order?.deliveries.find((item) => item.id === deliveryId) : undefined;
  if (!order || (deliveryId && !delivery)) return <Text c="dimmed">{DELIVERY_NOT_FOUND}</Text>;
  // eslint-disable-next-line no-restricted-syntax -- the one panel of a delivery, opened by openDeliveryForm.
  return <DeliveryForm order={order} delivery={delivery} readOnly={orderArchived(order, lists)} onDone={onDone} />;
}
