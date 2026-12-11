import { ListSkeleton } from '../feedback/Skeletons';
import { ErrorAlert } from '../feedback/ErrorAlert';
import { Anchor, Group, Paper, Stack, Text, ThemeIcon, Title } from '@mantine/core';
import { ArrowRightIcon } from '@phosphor-icons/react';
import { DragHandle } from '../dnd/DragHandle';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useGridHandle } from '../dnd/grid-handle';

interface SummaryCardProps {
  title: string;
  icon: ReactNode;
  /** Page with everything, and its link label. */
  to?: string;
  linkLabel?: string;
  /** Skeleton while the data loads. */
  loading?: boolean;
  /** The data could not be read: « Chargement impossible. » in place of the content, never an empty one. Optional. */
  failed?: boolean;
  /** Small line under the title: what the card shows (the view of a page). Optional. */
  note?: ReactNode;
  children: ReactNode;
}

/**
 * Summary card (the home page, « Ma journée »…): a title with its icon, a link to the full page, a note on what it shows, and a condensed content; in a
 * sortable grid, a handle moves it.
 * @param {SummaryCardProps} props Component props.
 * @returns {JSX.Element} Card.
 */
export function SummaryCard({ title, icon, to, linkLabel = 'Tout voir', loading, failed, note, children }: SummaryCardProps) {
  const handle = useGridHandle();
  return (
    <Paper withBorder radius="md" p="md" h="100%">
      <Stack gap="sm" h="100%">
        <Group justify="space-between" wrap="nowrap">
          <Group gap="xs" wrap="nowrap">
            {handle && <DragHandle item={title} size="sm" {...handle} />}
            <ThemeIcon variant="light" radius="md">
              {icon}
            </ThemeIcon>
            <Title order={2} size="h4">
              {title}
            </Title>
          </Group>
          {to && (
            <Anchor component={Link} to={to} size="sm">
              <Group gap={4} wrap="nowrap">
                {linkLabel}
                <ArrowRightIcon aria-hidden />
              </Group>
            </Anchor>
          )}
        </Group>
        {note && (
          <Text size="xs" c="dimmed" mt={-8}>
            {note}
          </Text>
        )}
        {failed ? <ErrorAlert p="xs">Chargement impossible.</ErrorAlert> : loading ? <ListSkeleton items={3} dense /> : children}
      </Stack>
    </Paper>
  );
}

/**
 * Small figure of a card, a link to the page that lists what it counts when given.
 * @param {{ label: string, value: ReactNode, color?: string, to?: string }} props Component props.
 * @returns {JSX.Element} Figure.
 */
export function CardFigure({ label, value, color, to }: { label: string; value: ReactNode; color?: string; to?: string }) {
  const figure = (
    <Stack gap={0} miw={0}>
      <Text size="xs" c="dimmed" truncate>
        {label}
      </Text>
      <Text fw={600} c={color} truncate>
        {value}
      </Text>
    </Stack>
  );
  return to ? (
    <Anchor component={Link} to={to} underline="hover" c="inherit" miw={0}>
      {figure}
    </Anchor>
  ) : (
    figure
  );
}
