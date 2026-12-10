import { Paper, Stack, Text } from '@mantine/core';
import { Caption } from './Caption';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { TextSkeleton } from '../feedback/Skeletons';
import { FEEDBACK_COLORS } from '../feedback/feedback-colors';
import classes from './StatTile.module.css';

interface StatTileProps {
  label: string;
  value: ReactNode;
  /** Detail under the value, in a color (red: something to do). */
  hint?: ReactNode;
  hintColor?: string;
  /** Color of the value (red: below zero). Optional. */
  valueColor?: string;
  /** Detail of the value under its hint (the balance of each account under the total). Optional. */
  details?: ReactNode;
  to?: string;
  loading?: boolean;
  /** The figure could not be loaded: « — » and « Chargement impossible » in the error colour, never a false value. Optional. */
  failed?: boolean;
}

/**
 * Key figure of the home page, linking to its page.
 * @param {StatTileProps} props Component props.
 * @returns {JSX.Element} Tile.
 */
export function StatTile({ label, value, hint, hintColor = 'dimmed', valueColor, details, to, loading, failed }: StatTileProps) {
  if (failed) return <StatTile label={label} value="—" hint="Chargement impossible" hintColor={FEEDBACK_COLORS.error} to={to} />;
  const content = (
    <Stack gap={2}>
      <Caption truncate>{label}</Caption>
      {loading ? (
        <TextSkeleton title lines={0} />
      ) : (
        <Text fw={700} fz="xl" lh={1.2} c={valueColor} truncate>
          {value}
        </Text>
      )}
      <Text size="xs" c={hintColor} truncate>
        {loading ? ' ' : (hint ?? ' ')}
      </Text>
      {!loading && details}
    </Stack>
  );
  return to ? (
    <Paper withBorder radius="md" p="md" component={Link} to={to} className={classes.tile}>
      {content}
    </Paper>
  ) : (
    <Paper withBorder radius="md" p="md">
      {content}
    </Paper>
  );
}
