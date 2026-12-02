import { Badge, type MantineSize } from '@mantine/core';
import { ArrowArcRightIcon } from '@phosphor-icons/react';

/** Word of a postponed event. */
const POSTPONED = 'Reporté';

/**
 * « Reporté » badge of an event postponed to another day (its date cancelled, a new event linked), the same everywhere.
 * @param {{ size?: MantineSize }} props Size. Optional.
 * @returns {JSX.Element} Badge.
 */
export function PostponedBadge({ size }: { size?: MantineSize }) {
  return (
    <Badge color="gray" variant="light" size={size} leftSection={<ArrowArcRightIcon aria-hidden />}>
      {POSTPONED}
    </Badge>
  );
}
