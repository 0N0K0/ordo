import { Group, Text } from '@mantine/core';
import type { ReactNode } from 'react';

/**
 * An alert icon with its words beside it, in the dark shade of its feedback colour (an overloaded day, a task with no
 * day): the icon is then named by the words (decorative).
 * @param {object} props Component props.
 * @param {ReactNode} props.icon Icon (decorative).
 * @param {string} props.words Words.
 * @param {string} props.color Mantine colour of the words (a feedback colour).
 * @returns {JSX.Element} Alert.
 */
export function AlertWords({ icon, words, color }: { icon: ReactNode; words: string; color: string }) {
  return (
    <Group component="span" gap={4} wrap="nowrap">
      {icon}
      <Text span size="sm" c={`${color}.7`}>
        {words}
      </Text>
    </Group>
  );
}
