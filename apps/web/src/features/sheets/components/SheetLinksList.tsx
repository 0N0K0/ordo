import { Anchor, Group, Stack, Text } from '@mantine/core';
import { Link } from 'react-router';
import { sheetPath } from '../../../app/pages';
import * as fmt from '../../../lib/format';
import { useSheets } from '../api';
import { ItemAvatar } from '../../../components/items/ItemAvatar';

/**
 * Sheets of a routine, an event or a task, read only (its read preview): each its avatar and a link to its sheet, followed by « × 2 »
 * when it is used several times; a sheet not found (deleted, not loaded yet) left out.
 * @param {{ links: readonly { sheetId: string, multiplier: number }[] }} props Sheets linked and their multipliers.
 * @returns {JSX.Element} Sheets.
 */
export function SheetLinksList({ links }: { links: readonly { sheetId: string; multiplier: number }[] }) {
  const { data: sheets } = useSheets();
  const byId = new Map((sheets ?? []).map((sheet) => [sheet.id, sheet]));
  return (
    <Stack gap={2}>
      {links.flatMap((link) => {
        const sheet = byId.get(link.sheetId);
        return sheet
          ? [
              <Group key={link.sheetId} gap="xs" wrap="nowrap">
                <ItemAvatar name={sheet.label} iconUrl={sheet.iconUrl} color={sheet.color} />
                <Anchor component={Link} to={sheetPath(sheet.id)} size="sm" truncate>
                  {sheet.label}
                </Anchor>
                {link.multiplier !== 1 && (
                  <Text size="xs" c="dimmed" ff="monospace">
                    × {fmt.number(link.multiplier)}
                  </Text>
                )}
              </Group>,
            ]
          : [];
      })}
    </Stack>
  );
}
