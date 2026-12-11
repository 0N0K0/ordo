import { Box, Group, Stack, Text } from '@mantine/core';
import type { ReactNode } from 'react';
import { Link, type To } from 'react-router';
import { plural } from '../../lib/text';
import classes from './CardList.module.css';
import tile from '../page/StatTile.module.css';
import { groupBy } from '@ordo/shared';
import { SubSection } from '../page/SubSection';

/** Rows shown at most in a list of a summary card; the others are counted below. */
export const CARD_ROWS = 10;

interface CardListProps<T> {
  items: T[];
  /** Row of an item (with its key). */
  render: (item: T) => ReactNode;
  /** Groups of the rows shown (the items sorted by it): its key and its title (a day). Optional. */
  group?: { key: (item: T) => string; title: (key: string) => ReactNode };
}

/**
 * List of a summary card: its first rows (under the titles of their groups), then « + N autres ».
 * @param {CardListProps<T>} props Component props.
 * @returns {JSX.Element} List.
 */
export function CardList<T>({ items, render, group }: CardListProps<T>) {
  const more = items.length - CARD_ROWS;
  const shown = items.slice(0, CARD_ROWS);
  return (
    <Stack gap={group ? 'sm' : 0}>
      {group
        ? [...groupBy(shown, group.key)].map(([key, rows]) => (
            <SubSection key={key} title={group.title(key)} gap={0}>
              {rows.map(render)}
            </SubSection>
          ))
        : shown.map(render)}
      {more > 0 && (
        <Text size="xs" c="dimmed" pt={4}>
          + {more} {plural(more, 'autre')}
        </Text>
      )}
    </Stack>
  );
}

interface CardRowProps {
  /** Page the row opens. */
  to: To;
  label: ReactNode;
  /** Line below the label, small. Optional. */
  subtitle?: ReactNode;
  /** Value on the right (amount, badge, date). Optional. */
  value?: ReactNode;
  /** Bold label and a subtitle not dimmed (an unread mail). Optional. */
  emphasis?: boolean;
}

/**
 * Row of a summary card: a link with a label, a subtitle below and a value on the right.
 * @param {CardRowProps} props Component props.
 * @returns {JSX.Element} Row.
 */
export function CardRow({ to, label, subtitle, value, emphasis = false }: CardRowProps) {
  return (
    <Link to={to} className={`${tile.tile} ${classes.row}`}>
      <Group justify="space-between" wrap="nowrap" gap="xs">
        <Stack gap={0} miw={0}>
          <Text size="sm" fw={emphasis ? 600 : undefined} truncate>
            {label}
          </Text>
          {subtitle && (
            <Text size="xs" c={emphasis ? undefined : 'dimmed'} truncate>
              {subtitle}
            </Text>
          )}
        </Stack>
        {value !== undefined && <Box style={{ flexShrink: 0 }}>{value}</Box>}
      </Group>
    </Link>
  );
}
