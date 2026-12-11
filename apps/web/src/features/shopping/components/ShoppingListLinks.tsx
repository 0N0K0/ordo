import { Anchor, Group, Text } from '@mantine/core';
import { Link } from 'react-router';
import { shoppingListPath } from '../../../app/pages';
import * as fmt from '../../../lib/format';
import type { ShoppingList } from '../api';
import { shoppingTotal } from '../lib/export';
import { ShoppingProgressBadge } from './ShoppingProgressBadge';

/**
 * Shopping lists of an item, read: each a link to its list, its progress and its total, the same in the panel of a task
 * and its read preview.
 * @param {{ shoppingLists: readonly ShoppingList[] }} props Shopping lists.
 * @returns {JSX.Element} Lists.
 */
export function ShoppingListLinks({ shoppingLists }: { shoppingLists: readonly ShoppingList[] }) {
  return (
    <>
      {shoppingLists.map((list) => {
        const total = shoppingTotal(list.items);
        return (
          <Group key={list.id} gap="xs" wrap="nowrap">
            <Anchor component={Link} to={shoppingListPath(list.id)} size="sm" truncate style={{ flex: 1 }}>
              {list.label}
            </Anchor>
            <ShoppingProgressBadge items={list.items} />
            {total > 0 && (
              <Text size="xs" c="dimmed" ff="monospace">
                {fmt.money(total)}
              </Text>
            )}
          </Group>
        );
      })}
    </>
  );
}
