import { Anchor, Group, Paper, Stack, Text } from '@mantine/core';
import { ArrowSquareOutIcon, PackageIcon, PencilSimpleIcon, PlusIcon } from '@phosphor-icons/react';
import { ActionButton } from '../../../components/actions/ActionButton';
import { IconAction } from '../../../components/actions/IconAction';
import { EXTERNAL_LINK } from '../../../components/actions/link-props';
import { RemoveButton } from '../../../components/actions/RemoveButton';
import { StateButton } from '../../../components/data-table/cells/StateButton';
import { confirmDestructive } from '../../../components/dialogs/confirm-destructive';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { notifySuccess, ON_ERROR } from '../../../components/feedback/notify';
import { ItemBadge } from '../../../components/items/ItemBadge';
import { SubSection } from '../../../components/page/SubSection';
import { openFormPanel } from '../../../components/panels/panels';
import { useNow } from '../../../hooks/use-now';
import { countOf } from '../../../lib/text';
import { useStockProposal } from '../../stock/hooks/use-stock-proposal';
import type { ShoppingOrder } from '../api';
import { useOrderMutations } from '../api/orders';
import { DELIVERY_RECEIVED_STATES, deliveryName, deliveryStateBadge, deliveryWindow, receptionSummary } from '../lib/delivery-format';
import { DeliveryForm } from './DeliveryForm';

/**
 * Deliveries of an order, parcels or pickups: each with its state (« À venir », « En retard », « Livrée le … », « À
 * retirer avant le … », « Retirée le … », read now), when and where it is expected, its items (how many received,
 * missing, replaced, sent back) and its tracking; received in a click (its items received as planned: bought, but those
 * marked missing; those followed in stock proposed for the stock), changed or removed; a new one added. Each item is
 * received in the table of the items (« Manquant », the quantity received, « Remplacé par »).
 * @param {{ order: ShoppingOrder, readOnly: boolean }} props Order, and whether it is read only (its list archived).
 * @returns {JSX.Element} Section.
 */
export function OrderDeliveries({ order, readOnly }: { order: ShoppingOrder; readOnly: boolean }) {
  const { setDeliveryReceived, deleteDelivery } = useOrderMutations();
  const propose = useStockProposal();
  // The states follow the time (late once the period has passed), read each minute.
  const now = useNow(true, 60_000);
  return (
    <SubSection
      title="Livraisons"
      gap="xs"
      action={
        !readOnly && (
          <ActionButton priority="secondary" size="xs" icon={<PlusIcon aria-hidden />} onClick={() => openFormPanel('Nouvelle livraison', (close) => <DeliveryForm order={order} onDone={close} />)}>
            Ajouter une livraison
          </ActionButton>
        )
      }
    >
      {order.deliveries.length === 0 && <EmptyState compact icon={<PackageIcon aria-hidden />} message="Aucune livraison : ajoutez-en une par colis (ou par retrait)." />}
      {order.deliveries.map((delivery) => {
        const items = order.items.filter((item) => item.deliveryId === delivery.id);
        return (
          <Paper key={delivery.id} withBorder radius="sm" p="xs">
            <Group justify="space-between" wrap="nowrap" align="flex-start">
              <Stack gap={2} style={{ minWidth: 0 }}>
                <Group gap={6}>
                  <PackageIcon aria-hidden />
                  <Text size="sm" fw={600}>
                    {deliveryName(delivery)}
                  </Text>
                  <ItemBadge size="sm" variant="light" item={deliveryStateBadge(delivery, now)} />
                </Group>
                <Text size="xs" c="dimmed">
                  {[deliveryWindow(delivery), delivery.address, countOf(items.length, 'élément'), receptionSummary(items)].filter(Boolean).join(' · ')}
                </Text>
                {delivery.trackingUrl && (
                  <Anchor href={delivery.trackingUrl} {...EXTERNAL_LINK} size="xs">
                    Suivi <ArrowSquareOutIcon aria-hidden style={{ verticalAlign: 'middle' }} />
                  </Anchor>
                )}
              </Stack>
              {!readOnly && (
                <Group gap={2} wrap="nowrap">
                  <StateButton
                    {...DELIVERY_RECEIVED_STATES}
                    value={Boolean(delivery.receivedAt)}
                    label={deliveryName(delivery)}
                    loading={setDeliveryReceived.isPending && setDeliveryReceived.variables?.id === delivery.id}
                    onChange={(received) =>
                      setDeliveryReceived.mutate(
                        { id: delivery.id, received },
                        {
                          onSuccess: (ids) => {
                            if (received) notifySuccess(delivery.pickup ? 'Retrait réceptionné.' : 'Livraison réceptionnée.');
                            propose(order.items.filter((item) => ids.includes(item.id)));
                          },
                          ...ON_ERROR,
                        },
                      )
                    }
                  />
                  <IconAction
                    label="Modifier"
                    aria-label="Modifier la livraison"
                    onClick={() => openFormPanel('Modifier la livraison', (close) => <DeliveryForm order={order} delivery={delivery} onDone={close} />)}
                  >
                    <PencilSimpleIcon aria-hidden />
                  </IconAction>
                  <RemoveButton
                    label="Supprimer"
                    aria-label="Supprimer la livraison"
                    onClick={() =>
                      confirmDestructive({
                        title: 'Supprimer la livraison',
                        risks: 'La livraison sera supprimée ; ses éléments restent dans la commande, sans livraison.',
                        run: () => deleteDelivery.mutateAsync({ id: delivery.id }),
                      })
                    }
                  />
                </Group>
              )}
            </Group>
          </Paper>
        );
      })}
    </SubSection>
  );
}
