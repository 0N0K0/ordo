import * as fmt from '../../../lib/format';
import type { ShoppingList } from '../api';
import type { YesNoStates } from '../../../components/data-table/table/data-table';

type Delivery = ShoppingList['deliveries'][number];

/** States of « Réceptionnée » of a delivery on its state button: a green check once received (its items bought), an empty gray round before. */
export const DELIVERY_RECEIVED_STATES: YesNoStates = {
  labels: { yes: 'Réceptionnée', no: 'À réceptionner' },
  toggleLabels: { yes: 'Marquer comme réceptionnée (ses éléments achetés)', no: 'Marquer comme pas encore réceptionnée' },
};

/**
 * When a delivery is expected: « du 12 au 14 nov. », « le 12 nov. », nothing without dates.
 * @param {Delivery} delivery Delivery.
 * @returns {string} Text.
 */
export function deliveryWindow(delivery: Delivery): string {
  const from = delivery.windowFrom ? fmt.day(delivery.windowFrom) : null;
  const to = delivery.windowTo ? fmt.day(String(delivery.windowTo)) : null;
  if (from && to && from !== to) return `du ${from} au ${to}`;
  return from || to ? `le ${from ?? to}` : '';
}

/**
 * Name of a delivery of a list: its label, else « Retrait » / « Livraison » and when it is expected; nothing for none.
 * @param {readonly Delivery[]} deliveries Deliveries of the list.
 * @param {string | null | undefined} id Delivery.
 * @returns {string} Name.
 */
export function deliveryLabel(deliveries: readonly Delivery[], id: string | null | undefined): string {
  const delivery = deliveries.find((item) => item.id === id);
  return delivery ? delivery.label || `${delivery.pickup ? 'Retrait' : 'Livraison'} ${deliveryWindow(delivery)}`.trim() : '';
}
