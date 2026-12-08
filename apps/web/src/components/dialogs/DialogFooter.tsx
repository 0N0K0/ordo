import { useContext, type ReactNode } from 'react';
import { InDialogContext } from './in-dialog';
import { usePublishedHeight } from '../../hooks/use-published-height';
import classes from './DialogFooter.module.css';

/**
 * Footer of a dialog or a panel (a modal, the side panel, the settings sidebar), always visible: its content scrolls
 * above it, its buttons never at the bottom of the content. Out of them (an edit in place on a page), the buttons as
 * they are. Its distance from what is above it is the gap of its Stack (it must be a direct child of the Stack of the
 * form, last). Its height is published on what scrolls above it (`--onoko-dialog-footer-room`). Used by `FormActions`
 * and `DestructiveActions`.
 * @param {{ children: ReactNode }} props Component props: the buttons.
 * @returns {JSX.Element} Footer.
 */
export function DialogFooter({ children }: { children: ReactNode }) {
  const inDialog = useContext(InDialogContext);
  // Its height, on what scrolls above it: a field reached from the keyboard is scrolled above it (styles/dialogs.css).
  const ref = usePublishedHeight<HTMLDivElement>('--onoko-dialog-footer-room', { target: scrollingParent });
  if (!inDialog) return <>{children}</>;
  return (
    <div ref={ref} className={classes.footer}>
      {children}
    </div>
  );
}

/**
 * What scrolls around an element: its nearest parent that scrolls vertically (the body of the panel, the content of
 * the modal, the settings sidebar).
 * @param {HTMLElement} element Element.
 * @returns {HTMLElement | null} Parent that scrolls, or null.
 */
function scrollingParent(element: HTMLElement): HTMLElement | null {
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    if (/^(auto|scroll)$/.test(getComputedStyle(parent).overflowY)) return parent;
  }
  return null;
}
