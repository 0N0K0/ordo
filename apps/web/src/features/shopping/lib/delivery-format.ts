import { DELIVERY_STATE_LABELS, deliveryState, type DeliveryStateKind } from '@ordo/shared';
import * as fmt from '../../../lib/format';
import { parisDay } from '../../../lib/dates';
import type { ShoppingItem } from '../api';
import type { ShoppingDelivery } from '../api/orders';
import { countOf } from '../../../lib/text';
import type { YesNoStates } from '../../../components/data-table/table/data-table';
import { FEEDBACK_COLORS, LATE_COLOR } from '../../../components/feedback/feedback-colors';

/** Message of a delivery (or its order) deleted since: its panel, its preview in the agenda. */
export const DELIVERY_NOT_FOUND = 'Livraison introuvable.';

/** States of « Réceptionnée » of a delivery on its state button: a green check once received (its items bought), an empty gray round before. */
export const DELIVERY_RECEIVED_STATES: YesNoStates = {
  labels: { yes: 'Réceptionnée', no: 'À réceptionner' },
  toggleLabels: { yes: 'Marquer comme réceptionnée (ses éléments reçus comme prévu, sauf les manquants)', no: 'Marquer comme pas encore réceptionnée' },
};

/** Colour of the badge of each state of a delivery: to come and to pick up blue, late orange, received green. */
const STATE_COLORS: Record<DeliveryStateKind, string> = {
  UPCOMING: FEEDBACK_COLORS.info,
  LATE: LATE_COLOR,
  DELIVERED: FEEDBACK_COLORS.success,
  TO_PICK_UP: FEEDBACK_COLORS.info,
  PICKED_UP: FEEDBACK_COLORS.success,
};

/**
 * When a delivery is expected: « 12 déc. 17:00 – 19:00 » within a day, « du 10 déc. 08:00 au 12 déc. 23:59 », « dès le
 * … », « jusqu’au … », nothing without period.
 * @param {Pick<ShoppingDelivery, 'windowFrom' | 'windowTo'>} delivery Delivery.
 * @returns {string} Text.
 */
export function deliveryWindow({ windowFrom: from, windowTo: to }: Pick<ShoppingDelivery, 'windowFrom' | 'windowTo'>): string {
  if (from && to) return parisDay(from) === parisDay(to) ? `${fmt.dateTimeShort(from)} – ${fmt.time(to)}` : `du ${fmt.dateTimeShort(from)} au ${fmt.dateTimeShort(to)}`;
  if (from) return `dès le ${fmt.dateTimeShort(from)}`;
  return to ? `jusqu’au ${fmt.dateTimeShort(to)}` : '';
}

/**
 * State of a delivery as its badge shows it (`deliveryState`, read now): « À venir », « En retard », « Livrée le … »;
 * a pickup « À retirer avant le … », « Retirée le … ».
 * @param {Pick<ShoppingDelivery, 'pickup' | 'windowFrom' | 'windowTo' | 'receivedAt'>} delivery Delivery.
 * @param {number} [now] Now (ms). Optional. Default = now.
 * @returns {{ id: DeliveryStateKind, label: string, color: string }} State, its words and its colour.
 */
export function deliveryStateBadge(delivery: Pick<ShoppingDelivery, 'pickup' | 'windowFrom' | 'windowTo' | 'receivedAt'>, now: number = Date.now()): { id: DeliveryStateKind; label: string; color: string } {
  const { kind, at } = deliveryState(delivery, now);
  const name = DELIVERY_STATE_LABELS[kind];
  const label = (kind === 'DELIVERED' || kind === 'PICKED_UP') && at ? `${name} le ${fmt.day(at)}` : kind === 'TO_PICK_UP' && at ? `${name} avant le ${fmt.dateTimeShort(at)}` : name;
  return { id: kind, label, color: STATE_COLORS[kind] };
}

/**
 * Short name of a delivery, where its period is told apart (the agenda, « Ma journée »): its label, else « Retrait » /
 * « Livraison ».
 * @param {Pick<ShoppingDelivery, 'label' | 'pickup'>} delivery Delivery.
 * @returns {string} Name.
 */
export const deliveryTitle = (delivery: Pick<ShoppingDelivery, 'label' | 'pickup'>): string => delivery.label || (delivery.pickup ? 'Retrait' : 'Livraison');

/**
 * Name of a delivery with its order, where it is shown apart from its order (the agenda, its preview): « Drive ·
 * Commande Drive Leclerc n° 4521 ».
 * @param {Pick<ShoppingDelivery, 'label' | 'pickup'> & { order: { label: string } }} delivery Delivery, with the name of its order.
 * @returns {string} Name.
 */
export const deliveryOrderTitle = (delivery: Pick<ShoppingDelivery, 'label' | 'pickup'> & { order: { label: string } }): string => `${deliveryTitle(delivery)} · ${delivery.order.label}`;

/**
 * Name of a delivery: its label, else « Retrait » / « Livraison » and when it is expected.
 * @param {Pick<ShoppingDelivery, 'label' | 'pickup' | 'windowFrom' | 'windowTo'>} delivery Delivery.
 * @returns {string} Name.
 */
export const deliveryName = (delivery: Pick<ShoppingDelivery, 'label' | 'pickup' | 'windowFrom' | 'windowTo'>): string => delivery.label || `${deliveryTitle(delivery)} ${deliveryWindow(delivery)}`.trim();

/**
 * Name of a delivery among some (`deliveryName`); nothing for none.
 * @param {readonly ShoppingDelivery[]} deliveries Deliveries.
 * @param {string | null | undefined} id Delivery.
 * @returns {string} Name.
 */
export function deliveryLabel(deliveries: readonly ShoppingDelivery[], id: string | null | undefined): string {
  const delivery = deliveries.find((item) => item.id === id);
  return delivery ? deliveryName(delivery) : '';
}

/**
 * How the items of a delivery were received: « 2 reçus, 1 manquant, 1 remplacé, 1 renvoyé » (those that are), nothing
 * while none is.
 * @param {readonly Pick<ShoppingItem, 'purchasedAt' | 'missingFromDelivery' | 'replacementId' | 'returnedAt'>[]} items Items of the delivery.
 * @returns {string} Text.
 */
export function receptionSummary(items: readonly Pick<ShoppingItem, 'purchasedAt' | 'missingFromDelivery' | 'replacementId' | 'returnedAt'>[]): string {
  const bought = items.filter((item) => item.purchasedAt);
  const parts: [number, string][] = [
    [bought.length, 'reçu'],
    [items.filter((item) => item.missingFromDelivery).length, 'manquant'],
    [bought.filter((item) => item.replacementId).length, 'remplacé'],
    [bought.filter((item) => item.returnedAt).length, 'renvoyé'],
  ];
  return parts
    .filter(([count]) => count > 0)
    .map(([count, word]) => countOf(count, word))
    .join(', ');
}
