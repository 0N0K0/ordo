import { Stack, Text } from '@mantine/core';
import * as fmt from '../../../lib/format';
import { useLists } from '../api';
import { ListName } from './ListName';

/**
 * Lists of a routine, an event or a task, read only (its read preview): each its avatar and a link to its list, followed by « × 2 »
 * when it is used several times; a list not found (deleted, not loaded yet) left out.
 * @param {{ links: readonly { listId: string, multiplier: number }[] }} props Lists linked and their multipliers.
 * @returns {JSX.Element} Lists.
 */
export function ListLinksList({ links }: { links: readonly { listId: string; multiplier: number }[] }) {
  const { data: lists } = useLists();
  const byId = new Map((lists ?? []).map((list) => [list.id, list]));
  return (
    <Stack gap={2}>
      {links.flatMap((link) => {
        const list = byId.get(link.listId);
        return list
          ? [
              <ListName key={link.listId} list={list}>
                {link.multiplier !== 1 && (
                  <Text size="xs" c="dimmed" ff="monospace">
                    × {fmt.number(link.multiplier)}
                  </Text>
                )}
              </ListName>,
            ]
          : [];
      })}
    </Stack>
  );
}
