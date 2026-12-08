import type { ReactNode } from 'react';
import classes from './StickyTop.module.css';

/**
 * Band at the top of what scrolls (the side panel, a full screen view), over the content that passes under it: the
 * label of a form (`LabelField`), the title line of a panel (`DetailLayout`), the header of the store mode. It sticks
 * within its parent only: the last one that holds the content.
 * @param {{ children: ReactNode, className?: string }} props Component props: what stays at the top, and its own class (its layout). Optional class.
 * @returns {JSX.Element} Band.
 */
export function StickyTop({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={className ? `${classes.top} ${className}` : classes.top}>{children}</div>;
}
