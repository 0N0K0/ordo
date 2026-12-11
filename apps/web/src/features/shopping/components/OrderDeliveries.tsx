import { Anchor, Group, Paper, Stack, Text } from '@mantine/core';
import { ArrowSquareOutIcon, PackageIcon, PencilSimpleIcon, PlusIcon } from '@phosphor-icons/react';
import { ActionButton } from '../../../components/actions/ActionButton';
import { IconAction } from '../../../components/actions/IconAction';
import { EXTERNAL_LINK } from '../../../components/actions/link-props';
import { RemoveButton } from '../../../components/actions/RemoveButton';
import { confirmDestructive } from '../../../components/dialogs/confirm-destructive';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { ItemBadge } from '../../../components/items/ItemBadge';
import { SubSection } from '../../../components/page/SubSection';
import { useNow } from '../../../hooks/use-now';
import { countOf } from '../../../lib/text';
import type { ShoppingOrder } from '../api';
import { useOrderMutations } from '../api/orders';
import { DeliveryReceivedButton } from './DeliveryReceivedButton';
import { openDeliveryForm } from './open-delivery-form';
import { deliveryName, deliveryStateBadge, deliveryWindow, receptionSummary } from '../lib/delivery-format';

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
  const { deleteDelivery } = useOrderMutations();
  // The states follow the time (late once the period has passed), read each minute.
  const now = useNow(true, 60_000);
  return (
    <SubSection
      title="Livraisons"
      gap="xs"
      action={
        !readOnly && (
          <ActionButton priority="secondary" size="xs" icon={<PlusIcon aria-hidden />} onClick={() => openDeliveryForm(order.id)}>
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
                  <DeliveryReceivedButton delivery={delivery} items={items} />
                  <IconAction
                    label="Modifier"
                    aria-label="Modifier la livraison"
                    onClick={() => openDeliveryForm(order.id, delivery.id)}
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
