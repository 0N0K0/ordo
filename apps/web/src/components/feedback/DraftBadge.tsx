import { Badge, type MantineSize } from '@mantine/core';
import type { CSSProperties } from 'react';
import { NotePencilIcon } from '@phosphor-icons/react';
import { DRAFT_NAME } from '@ordo/shared';

/**
 * « Brouillon » badge of a draft, the same everywhere: an element prepared that counts nowhere yet (a task, a routine,
 * a forecast, a budget, a recurring invoice, a shopping list, a list), or a document not validated yet.
 * @param {{ size?: MantineSize, style?: CSSProperties }} props Size (the header of a document: `md`, a row: `xs`; optional, default = `sm`), style (optional).
 * @returns {JSX.Element} Badge.
 */
export function DraftBadge({ size = 'sm', style }: { size?: MantineSize; style?: CSSProperties }) {
  return (
    <Badge size={size} variant="light" color="gray" leftSection={<NotePencilIcon aria-hidden />} style={style}>
      {/* eslint-disable-next-line no-restricted-syntax -- DraftBadge itself. */}
      {DRAFT_NAME}
    </Badge>
  );
}
