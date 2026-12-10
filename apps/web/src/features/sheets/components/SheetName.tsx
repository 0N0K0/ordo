import { Anchor, Group } from '@mantine/core';
import { Link } from 'react-router';
import { sheetPath } from '../../../app/pages';
import { ItemAvatar } from '../../../components/items/ItemAvatar';
import type { ReactNode } from 'react';

/**
 * A sheet named as a link to its page, after its avatar (its image, or its initials on its color), with what follows it
 * (« × 2 »).
 * @param {{ sheet: { id: string, label: string, iconUrl?: string | null, color?: string | null }, children?: ReactNode }} props Sheet, and what follows its name. Optional children.
 * @returns {JSX.Element} Name.
 */
export function SheetName({ sheet, children }: { sheet: { id: string; label: string; iconUrl?: string | null; color?: string | null }; children?: ReactNode }) {
  return (
    <Group gap="xs" wrap="nowrap">
      <ItemAvatar name={sheet.label} iconUrl={sheet.iconUrl} color={sheet.color} />
      <Anchor component={Link} to={sheetPath(sheet.id)} size="sm" truncate>
        {sheet.label}
      </Anchor>
      {children}
    </Group>
  );
}
