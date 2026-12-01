import { Badge, type MantineSize } from '@mantine/core';
import { CalendarXIcon } from '@phosphor-icons/react';
import { agreed } from '@ordo/shared';

/**
 * « Annulé » badge of an occurrence cancelled (an event, an occurrence of a routine), the same everywhere, with the
 * reason of its exception when it has one: « Annulée · Fermeture » (the text whole in its title).
 * @param {{ feminine?: boolean, reason?: string | null, size?: MantineSize }} props Agreement with a feminine noun (« Annulée »), « Motif » of its exception (optional), size.
 * @returns {JSX.Element} Badge.
 */
export function CancelledBadge({ feminine = false, reason, size }: { feminine?: boolean; reason?: string | null; size?: MantineSize }) {
  const text = `${agreed('Annulé', feminine)}${reason ? ` · ${reason}` : ''}`;
  return (
    <Badge color="gray" variant="light" size={size} leftSection={<CalendarXIcon aria-hidden />} title={text} maw={280}>
      {text}
    </Badge>
  );
}
