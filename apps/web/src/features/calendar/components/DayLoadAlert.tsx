import type { DayLoad } from '@ordo/shared';
import { Group, Text } from '@mantine/core';
import { WarningCircleIcon } from '@phosphor-icons/react';
import { FEEDBACK_COLORS } from '../../../components/feedback/feedback-colors';
import { YesNoIcon } from '../../../components/data-table/cells/YesNoIcon';
import { WARNING_YES_ICONS, type YesNoIcons } from '../../../components/data-table/table/data-table';
import { dayLoadWords } from '../lib/day-load-words';

/** Icon of an overloaded day: the orange warning triangle, a red circled mark past 24 hours. */
const LOAD_ICONS: Record<NonNullable<DayLoad['level']>, YesNoIcons> = {
  warning: WARNING_YES_ICONS,
  error: { yes: { icon: WarningCircleIcon, tone: 'error' } },
};

/**
 * Alert of an overloaded day (`dayLoad`): an orange triangle past the hours available, a red circled mark past
 * 24 hours, named by its words (`dayLoadWords`: on hover and for screen readers), with them beside it when asked;
 * nothing when the day is not overloaded.
 * @param {object} props Component props.
 * @param {DayLoad | null | undefined} props.load Load of the day; none: nothing.
 * @param {boolean} [props.withWords=false] Its words beside the icon. Optional. Default = false.
 * @param {number} [props.size=14] Size of the icon (px). Optional. Default = 14.
 * @returns {JSX.Element | null} Alert.
 */
export function DayLoadAlert({ load, withWords = false, size = 14 }: { load: DayLoad | null | undefined; withWords?: boolean; size?: number }) {
  if (!load?.level) return null;
  const words = dayLoadWords(load) ?? '';
  const icon = <YesNoIcon value labels={{ yes: words, no: '' }} icons={LOAD_ICONS[load.level]} size={size} decorative={withWords} />;
  if (!withWords) return icon;
  return (
    <Group gap={4} wrap="nowrap">
      {icon}
      <Text size="sm" c={`${FEEDBACK_COLORS[load.level]}.7`}>
        {words}
      </Text>
    </Group>
  );
}
