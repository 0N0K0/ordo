import type { ReactNode } from 'react';
import classes from './Refreshing.module.css';

/**
 * Content shown while its next data load (another account, another period): dimmed and marked busy, so the numbers of
 * before are not read as the new ones; it stays in place (no jump).
 * @param {{ active: boolean, children: ReactNode }} props Whether the data shown are those of before, and the content.
 * @returns {JSX.Element} Content.
 */
export function Refreshing({ active, children }: { active: boolean; children: ReactNode }) {
  return (
    <div className={classes.root} data-refreshing={active || undefined} aria-busy={active || undefined}>
      {children}
    </div>
  );
}
