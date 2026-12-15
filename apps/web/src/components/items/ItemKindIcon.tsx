import { Tooltip } from '@mantine/core';
import { ArrowsClockwiseIcon, CalendarBlankIcon, CheckSquareIcon, type Icon } from '@phosphor-icons/react';

/** Kinds of items listed together (« Ma journée », the agenda): an event, a task, a routine. */
export type ItemKind = 'event' | 'task' | 'routine';

/** Icon and name of each kind of items. */
const KINDS: Record<ItemKind, { icon: Icon; label: string }> = {
  event: { icon: CalendarBlankIcon, label: 'Évènement' },
  task: { icon: CheckSquareIcon, label: 'Tâche' },
  routine: { icon: ArrowsClockwiseIcon, label: 'Routine' },
};

interface ItemKindIconProps {
  kind: ItemKind;
  /** Size, in px. Optional. Default = 16. */
  size?: number;
  /** Colour of the icon. Optional. Default = that of the text. */
  color?: string;
}

/**
 * Small icon of the kind of an item, before its label wherever items of several kinds are listed together, the same
 * everywhere: an event (a calendar), a task (a checked box), a routine (two arrows in a circle); named « Évènement »,
 * « Tâche », « Routine »: its one accessible name (`aria-label`; the icon itself hidden), shown in a tooltip on hover
 * (its content hidden from assistive technologies: the name is not read twice).
 * @param {ItemKindIconProps} props Component props.
 * @returns {JSX.Element} Icon.
 */
export function ItemKindIcon({ kind, size = 16, color }: ItemKindIconProps) {
  const { icon: KindIcon, label } = KINDS[kind];
  return (
    <Tooltip label={<span aria-hidden>{label}</span>}>
      <span role="img" aria-label={label} style={{ display: 'inline-flex', flexShrink: 0 }}>
        <KindIcon aria-hidden size={size} color={color} />
      </span>
    </Tooltip>
  );
}
