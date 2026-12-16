import { Paper, UnstyledButton } from '@mantine/core';
import { useEffect, type ReactNode } from 'react';
import { useScrollIntoView } from '../../hooks/use-scroll-into-view';
import classes from './ListCard.module.css';

/** What a card opens: a click on it, named for the screen readers (its content stays plain text, outside the button). */
type ListCardOpen = { onClick: () => void; label: string } | { onClick?: undefined; label?: undefined };

type ListCardProps = ListCardOpen & {
  children: ReactNode;
  /** Muted (an item turned off). Optional. Default = false. */
  muted?: boolean;
  /** Opened in place (an item edited, a new one): scrolled into view when it shows, its `data-autofocus` field focused. Optional. Default = false. */
  opened?: boolean;
};

/**
 * A card of a list of cards, stacked one under the other (the columns of the page « Alarmes »: an alarm, a saved
 * timer, a reminder to come), the same everywhere: bordered, rounded, padded; muted for an item turned off. With
 * `onClick`, a button named `label` covers the whole card (its content is not inside the button, so it may hold any
 * block): tinted under the pointer, outlined on keyboard focus. Opened in place (`opened`: a form in its card), it is
 * scrolled into view when it shows, its field marked `data-autofocus` focused.
 * @param {ListCardProps} props Component props.
 * @returns {JSX.Element} Card.
 */
export function ListCard({ children, onClick, label, muted = false, opened = false }: ListCardProps) {
  const ref = useScrollIntoView<HTMLDivElement>(opened);
  // Opened in place: its field marked `data-autofocus` takes the focus (as in a panel), the button that opened it often disabled meanwhile.
  useEffect(() => {
    if (opened) ref.current?.querySelector<HTMLElement>('[data-autofocus]')?.focus({ preventScroll: true });
  }, [opened, ref]);
  const className = [classes.root, muted && classes.muted, onClick && classes.clickable].filter(Boolean).join(' ');
  return (
    <Paper ref={ref} withBorder radius="md" p="md" className={className}>
      {onClick && <UnstyledButton className={classes.cover} onClick={onClick} aria-label={label} />}
      {children}
    </Paper>
  );
}
