import { openFormPanel } from '../../../components/panels/panels';
import { DeliveryPanel } from './DeliveryPanel';

/**
 * Opens the form of a delivery of an order in the side panel (`DeliveryPanel`): « Modifier la livraison » (each field
 * saved as it changes), or « Nouvelle livraison » without one; the order and the delivery read from the orders.
 * @param {string} orderId Order.
 * @param {string} [deliveryId] Delivery changed. Optional. Default = a new one.
 * @returns {void}
 */
export function openDeliveryForm(orderId: string, deliveryId?: string): void {
  openFormPanel(deliveryId ? 'Modifier la livraison' : 'Nouvelle livraison', (close) => <DeliveryPanel orderId={orderId} deliveryId={deliveryId} onDone={close} />);
}
