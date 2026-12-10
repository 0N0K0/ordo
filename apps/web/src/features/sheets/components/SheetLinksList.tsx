import { Stack, Text } from '@mantine/core';
import * as fmt from '../../../lib/format';
import { useSheets } from '../api';
import { SheetName } from './SheetName';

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
              <SheetName key={link.sheetId} sheet={sheet}>
                {link.multiplier !== 1 && (
                  <Text size="xs" c="dimmed" ff="monospace">
                    × {fmt.number(link.multiplier)}
                  </Text>
                )}
              </SheetName>,
            ]
          : [];
      })}
    </Stack>
  );
}
