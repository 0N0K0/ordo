import { StateButton } from '../../../components/data-table/cells/StateButton';
import { notifySuccess, ON_ERROR } from '../../../components/feedback/notify';
import { useStockProposal } from '../../stock/hooks/use-stock-proposal';
import type { ShoppingItem } from '../api';
import { useOrderMutations, type ShoppingDelivery } from '../api/orders';
import { DELIVERY_RECEIVED_STATES, deliveryName } from '../lib/delivery-format';

interface DeliveryReceivedButtonProps {
  delivery: Pick<ShoppingDelivery, 'id' | 'label' | 'pickup' | 'windowFrom' | 'windowTo' | 'receivedAt'>;
  /** Items it brings (those bought by its reception are proposed for the stock). */
  items: readonly ShoppingItem[];
  /** Shown only (its order archived): disabled. Optional. Default = false. */
  readOnly?: boolean;
}

/**
 * State button « Réceptionnée » / « À réceptionner » of a delivery, the same on its order, in the agenda and in « Ma
 * journée »: received in a click (its items received as planned: bought, but those marked missing; « Livraison
 * réceptionnée. » or « Retrait réceptionné. », the items bought now followed in stock proposed for the stock), or no
 * longer received (its items stay bought).
 * @param {DeliveryReceivedButtonProps} props Component props.
 * @returns {JSX.Element} Button.
 */
export function DeliveryReceivedButton({ delivery, items, readOnly = false }: DeliveryReceivedButtonProps) {
  const { setDeliveryReceived } = useOrderMutations();
  const propose = useStockProposal();
  return (
    // eslint-disable-next-line no-restricted-syntax -- the one state button of the reception of a delivery.
    <StateButton
      {...DELIVERY_RECEIVED_STATES}
      value={Boolean(delivery.receivedAt)}
      label={deliveryName(delivery)}
      readOnly={readOnly}
      loading={setDeliveryReceived.isPending && setDeliveryReceived.variables?.id === delivery.id}
      onChange={(received) =>
        setDeliveryReceived.mutate(
          { id: delivery.id, received },
          {
            onSuccess: (ids) => {
              if (received) notifySuccess(delivery.pickup ? 'Retrait réceptionné.' : 'Livraison réceptionnée.');
              propose(items.filter((item) => ids.includes(item.id)));
            },
            ...ON_ERROR,
          },
        )
      }
    />
  );
}
