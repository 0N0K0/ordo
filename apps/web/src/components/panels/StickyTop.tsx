import type { ReactNode, Ref } from 'react';
import classes from './StickyTop.module.css';

/**
 * Band at the top of what scrolls (the side panel, a full screen view), over the content that passes under it: the
 * label of a form (`LabelField`), the title line of a panel (`DetailLayout`), the header of the store mode. It sticks
 * within its parent only: the last one that holds the content.
 * @param {{ children: ReactNode, className?: string, ref?: Ref<HTMLDivElement> }} props Component props: what stays at the top, its own class (its layout) and its element (measured). Optional class and ref.
 * @returns {JSX.Element} Band.
 */
export function StickyTop({ children, className, ref }: { children: ReactNode; className?: string; ref?: Ref<HTMLDivElement> }) {
  return (
    <div ref={ref} className={className ? `${classes.top} ${className}` : classes.top}>
      {children}
    </div>
  );
}
