import { formCallbacks } from '../../../components/feedback/form-feedback';
import { NoticeAlert } from '../../../components/feedback/NoticeAlert';
import { plural } from '../../../lib/text';
import { byPosition } from '@ordo/shared';
import { Anchor, Badge, CloseButton, Group, Modal, Stack, Text, Title } from '@mantine/core';
import { StateButton } from '../../../components/data-table/cells/StateButton';
import { BOUGHT_STATES } from '../hooks/use-shopping-columns';
import { ActionButton } from '../../../components/actions/ActionButton';
import { ItemAvatar } from '../../../components/items/ItemAvatar';
import { ArrowSquareOutIcon, PackageIcon } from '@phosphor-icons/react';
import { useState, type ReactNode } from 'react';
import { onMutationError } from '../../../components/feedback/notify';
import { useOrderMutations, type ShoppingDelivery } from '../api/orders';
import { useStockProposal } from '../../stock/hooks/use-stock-proposal';
import { deliveryWindow } from '../lib/delivery-format';
import { useShoppingData, useShoppingMutations, type ShoppingItem, type ShoppingList } from '../api';
import { NO_GROUP, shoppingRows, stockCovered, visibleRows } from '../lib/shopping-format';
import * as fmt from '../../../lib/format';
import classes from './Shopping.module.css';
import { StickyTop } from '../../../components/panels/StickyTop';
import { FoldHeading } from '../../../components/actions/FoldHeading';
import { Caption } from '../../../components/page/Caption';
import { EXTERNAL_LINK } from '../../../components/actions/link-props';
import { taggedKey } from '../../../lib/tagged-key';

interface HeadingProps {
  label: string;
  color: string | null;
  /** Image of the store or of the category. Optional. */
  iconUrl?: string | null;
  /** Items left to buy in it. */
  count: number;
  /** 0 for a store, 1 and more for its categories. */
  depth: number;
  collapsed: boolean;
  onToggle: () => void;
}

/**
 * Heading of a store or of a category, folding its items; its badge tells how many are left to buy.
 * @param {HeadingProps} props Component props.
 * @returns {JSX.Element} Heading.
 */
function Heading({ label, color, iconUrl, count, depth, collapsed, onToggle }: HeadingProps) {
  return (
    <FoldHeading
      className={classes.storeHeading}
      radius="md"
      data-depth={depth}
      expanded={!collapsed}
      onToggle={onToggle}
      style={{ paddingLeft: `calc(${Math.max(0, depth - 1)} * var(--mantine-spacing-md))` }}
      icon={(color || iconUrl) && <ItemAvatar name={label} iconUrl={iconUrl} color={color} size={depth === 0 ? 20 : 16} />}
      aside={
        <Badge size={depth === 0 ? 'lg' : 'md'} variant={count ? 'filled' : 'light'} color={count ? undefined : 'green'} aria-label={`${count} à acheter`}>
          {/* eslint-disable-next-line no-restricted-syntax -- 0 shown too, in green: all bought (CountBadge hides it). */}
          {count}
        </Badge>
      }
    >
      {depth === 0 ? (
        <Text fw={700} size="lg">
          {label}
        </Text>
      ) : (
        <Caption fw={depth <= 1 ? 700 : 600} size="sm">
          {label}
        </Caption>
      )}
    </FoldHeading>
  );
}

/**
 * Collect mode: the items to get as big rows bought with a thumb (a large « Acheté » state button, or a tap on the row): those of the deliveries of its orders (each
 * received in a tap), then by store and by category (as their tree), each folded or not with the number of items left;
 * the bought ones at the bottom.
 * @param {{ list: ShoppingList, deliveries: ShoppingDelivery[], onClose: () => void }} props Component props.
 * @param {ShoppingList} props.list List.
 * @param {ShoppingDelivery[]} props.deliveries Deliveries of the orders of the list.
 * @param {() => void} props.onClose Leaves the collect mode.
 * @returns {JSX.Element} Full screen view.
 */
export function StoreMode({ list, deliveries, onClose }: { list: ShoppingList; deliveries: ShoppingDelivery[]; onClose: () => void }) {
  const { data } = useShoppingData();
  const { setPurchased } = useShoppingMutations();
  const { setDeliveryReceived } = useOrderMutations();
  const propose = useStockProposal();
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  // Stores come in their order (by position).
  const stores = data?.shoppingStores ?? [];
  const known = new Set(stores.map((store) => store.id));
  const items = [...list.items].sort(byPosition);
  // Covered by the stock: nothing to buy.
  const toBuy = items.filter((item) => !item.purchasedAt && !stockCovered(item));
  const bought = items.filter((item) => item.purchasedAt);
  // Its orders: their deliveries first (to receive), then what is bought in stores.
  const delivered = new Set(deliveries.map((delivery) => delivery.id));
  const inStores = toBuy.filter((item) => !item.deliveryId || !delivered.has(item.deliveryId));
  const deliverySections = deliveries.map((delivery) => ({ delivery, items: toBuy.filter((item) => item.deliveryId === delivery.id) })).filter((section) => section.items.length > 0);
  const sections = [
    ...stores.map((store) => ({ key: store.id, label: store.label, color: store.color as string | null, iconUrl: store.iconUrl, items: inStores.filter((item) => item.storeId === store.id) })),
    { key: NO_GROUP, label: 'Sans magasin', color: null, items: inStores.filter((item) => !item.storeId || !known.has(item.storeId)) },
  ].filter((section) => section.items.length > 0);

  /**
   * Folds or unfolds a store or a category.
   * @param {string} key Key of the store, or "store:category".
   * @returns {void}
   */
  const toggle = (key: string) =>
    setCollapsed((current) => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  /**
   * Marks an item bought or to buy; once bought, proposes to put it in the stock.
   * @param {ShoppingItem} item Item.
   * @param {boolean} purchased Bought.
   * @returns {void}
   */
  const buy = (item: ShoppingItem, purchased: boolean) =>
    setPurchased.mutate({ id: item.id, purchased }, { onSuccess: () => purchased && propose([item]), onError: onMutationError });

  /**
   * One item, bought or not by its large state button or by a tap anywhere on its row.
   * @param {ShoppingItem} item Item.
   * @param {number} [depth=0] Indent. Optional.
   * @returns {JSX.Element} Row.
   */
  const row = (item: ShoppingItem, depth = 0) => (
    <div
      key={item.id}
      className={classes.storeRow}
      data-purchased={item.purchasedAt ? true : undefined}
      onClick={() => buy(item, !item.purchasedAt)}
      style={{ marginLeft: `calc(${depth} * var(--mantine-spacing-md))` }}
    >
      <StateButton {...BOUGHT_STATES} value={Boolean(item.purchasedAt)} label={item.label} size="xl" onChange={(purchased) => buy(item, purchased)} />
      <Text className={classes.storeName}>{item.label}</Text>
      {fmt.quantity(item) && (
        <Text size="md" fw={600} className={classes.nowrap}>
          {fmt.quantity(item)}
        </Text>
      )}
    </div>
  );

  /**
   * Categories (as their tree) and items of a store.
   * @param {string} storeKey Store key.
   * @param {ShoppingItem[]} storeItems Items to buy there.
   * @returns {ReactNode[]} Headings and rows.
   */
  const categories = (storeKey: string, storeItems: ShoppingItem[]): ReactNode[] => {
    const prefix = `${storeKey}:`;
    const folded = new Set([...collapsed].filter((key) => key.startsWith(prefix)).map((key) => key.slice(prefix.length)));
    const rows = shoppingRows(storeItems, 'category', { categories: data?.shoppingCategories ?? [], stores: [] });
    return visibleRows(rows, folded).map((entry) =>
      entry.kind === 'group' ? (
        <Heading
          key={`${prefix}${entry.id ?? NO_GROUP}`}
          label={entry.label}
          color={entry.color}
          iconUrl={data?.shoppingCategories.find((category) => category.id === entry.id)?.iconUrl}
          count={entry.items.length}
          depth={entry.depth + 1}
          collapsed={folded.has(entry.id ?? NO_GROUP)}
          onToggle={() => toggle(`${prefix}${entry.id ?? NO_GROUP}`)}
        />
      ) : (
        row(entry.item, entry.depth - 1)
      ),
    );
  };

  return (
    <Modal opened onClose={onClose} fullScreen withCloseButton={false} transitionProps={{ transition: 'fade', duration: 150 }}>
      <Stack gap="md" className={classes.storeList}>
        {/* Always visible: what is collected, and the way out. */}
        <StickyTop>
          <Group justify="space-between" wrap="nowrap">
            <Stack gap={0}>
              <Title order={2} size="h3">
                {list.label}
              </Title>
              <Text size="sm" c="dimmed">
                {toBuy.length} à acheter · {bought.length} sur {list.items.length} {plural(bought.length, 'acheté')}
              </Text>
            </Stack>
            <CloseButton size="lg" aria-label="Quitter le mode collecte" onClick={onClose} />
          </Group>
        </StickyTop>
        {toBuy.length === 0 && <NoticeAlert kind="success">Tout est acheté.</NoticeAlert>}
        {deliverySections.map(({ delivery, items: deliveryItems }) => (
          <Stack key={taggedKey('delivery', delivery.id)} gap="xs">
            <Heading
              label={delivery.label || (delivery.pickup ? 'Retrait' : 'Livraison')}
              color={null}
              count={deliveryItems.length}
              depth={0}
              collapsed={collapsed.has(taggedKey('delivery', delivery.id))}
              onToggle={() => toggle(taggedKey('delivery', delivery.id))}
            />
            <Group gap="sm" justify="space-between" wrap="wrap">
              <Text size="sm" c="dimmed">
                {[delivery.pickup ? 'À retirer' : 'À livrer', deliveryWindow(delivery), delivery.address].filter(Boolean).join(' · ')}
                {delivery.trackingUrl && /^https?:\/\//i.test(delivery.trackingUrl) && (
                  <>
                    {' · '}
                    <Anchor href={delivery.trackingUrl} {...EXTERNAL_LINK} size="sm">
                      Suivi <ArrowSquareOutIcon aria-hidden style={{ verticalAlign: 'middle' }} />
                    </Anchor>
                  </>
                )}
              </Text>
              <ActionButton
                priority="secondary"
                size="sm"
                icon={<PackageIcon aria-hidden />}
                onClick={() =>
                  setDeliveryReceived.mutate(
                    { id: delivery.id, received: true },
                    formCallbacks(null, 'Livraison réceptionnée.', (ids) => propose(list.items.filter((item) => ids.includes(item.id)))),
                  )
                }
              >
                Réceptionnée
              </ActionButton>
            </Group>
            {!collapsed.has(taggedKey('delivery', delivery.id)) && deliveryItems.map((item) => row(item))}
          </Stack>
        ))}
        {sections.map((section) => (
          <Stack key={section.key} gap="xs">
            <Heading
              label={section.label}
              color={section.color}
              iconUrl={'iconUrl' in section ? section.iconUrl : null}
              count={section.items.length}
              depth={0}
              collapsed={collapsed.has(section.key)}
              onToggle={() => toggle(section.key)}
            />
            {!collapsed.has(section.key) && categories(section.key, section.items)}
          </Stack>
        ))}
        {bought.length > 0 && (
          <Stack gap="xs">
            <FoldHeading className={classes.storeHeading} radius="md" data-depth={0} expanded={!collapsed.has('bought')} onToggle={() => toggle('bought')} count={bought.length}>
              <Text fw={700} size="lg" c="dimmed">
                Acheté
              </Text>
            </FoldHeading>
            {!collapsed.has('bought') && bought.map((item) => row(item))}
          </Stack>
        )}
      </Stack>
    </Modal>
  );
}
