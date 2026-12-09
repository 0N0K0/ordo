import { useEffect, useRef, type RefObject } from 'react';

/**
 * Scrolls an element into view, smoothly, when it becomes active (a card opened for editing, a list a modal opens on),
 * once it is shown (after the paint that lays it out).
 * @param {boolean} active Scrolled into view when it becomes true.
 * @param {ScrollLogicalPosition} [block='nearest'] Where it lands: `start` at the top, `nearest` as little as needed. Optional. Default = 'nearest'.
 * @returns {RefObject<T | null>} Ref of the element.
 */
export function useScrollIntoView<T extends HTMLElement>(active: boolean, block: ScrollLogicalPosition = 'nearest'): RefObject<T | null> {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (!active) return;
    // eslint-disable-next-line no-restricted-syntax -- the shared brick that scrolls an element into view.
    const timer = window.setTimeout(() => ref.current?.scrollIntoView({ block, behavior: 'smooth' }), 0);
    return () => window.clearTimeout(timer);
  }, [active, block]);
  return ref;
}
