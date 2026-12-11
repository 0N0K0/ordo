import { Anchor, Group } from '@mantine/core';
import { Link } from 'react-router';
import { listPath } from '../../../app/pages';
import { ItemAvatar } from '../../../components/items/ItemAvatar';
import type { ReactNode } from 'react';

/**
 * A list named as a link to its page, after its avatar (its image, or its initials on its color), with what follows it
 * (« × 2 »).
 * @param {{ list: { id: string, label: string, iconUrl?: string | null, color?: string | null }, children?: ReactNode }} props List, and what follows its name. Optional children.
 * @returns {JSX.Element} Name.
 */
export function ListName({ list, children }: { list: { id: string; label: string; iconUrl?: string | null; color?: string | null }; children?: ReactNode }) {
  return (
    <Group gap="xs" wrap="nowrap">
      <ItemAvatar name={list.label} iconUrl={list.iconUrl} color={list.color} />
      <Anchor component={Link} to={listPath(list.id)} size="sm" truncate>
        {list.label}
      </Anchor>
      {children}
    </Group>
  );
}
