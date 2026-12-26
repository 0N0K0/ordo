import { useLayoutEffect } from 'react';

/** CSS variable of Mantine's table: how far below the top of its scrolling area its sticky header sits. */
const HEAD_OFFSET = '--table-sticky-header-offset';

/** Attribute of the bar of a table (`DataViewBar`), sticking at the top of the page. */
export const TABLE_BAR_ATTRIBUTE = 'data-table-bar';

/** Attribute of the scrolling area of a table: a table inside it looks for no bar beyond it. */
export const TABLE_SCROLLER_ATTRIBUTE = 'data-table-scroller';

/**
 * Bar of a table: the bar just before its scrolling area or one of its parents (its own, or the one of the page above a
 * table without toolbar), never beyond the scrolling area of another table.
 * @param {HTMLElement} scroller Scrolling area of the table.
 * @returns {HTMLElement | null} Bar, or null.
 */
export function tableBar(scroller: HTMLElement): HTMLElement | null {
  for (let node: HTMLElement | null = scroller; node && !(node !== scroller && node.hasAttribute(TABLE_SCROLLER_ATTRIBUTE)); node = node.parentElement) {
    for (let sibling = node.previousElementSibling; sibling; sibling = sibling.previousElementSibling) {
      if (sibling.hasAttribute(TABLE_BAR_ATTRIBUTE)) return sibling as HTMLElement;
    }
  }
  return null;
}

/**
 * How far the header of a table goes down its own scrolling area to stay just under the bar of the table stuck at the
 * top of the page: the part of the area hidden under the bar, never below the bottom of the area (the header leaves
 * with the last rows).
 * @param {{ barBottom: number, top: number, height: number, headHeight: number }} box Bottom of the bar, top and height of the scrolling area, height of the header (pixels, in the window).
 * @returns {number} Offset of the header (pixels, 0: at the top of its area).
 */
export function headShift({ barBottom, top, height, headHeight }: { barBottom: number; top: number; height: number; headHeight: number }): number {
  return Math.round(Math.min(Math.max(0, barBottom - top), Math.max(0, height - headHeight)));
}

/** CSS variable of the height of the header of a table, on its scrolling area (what keyboard focus scrolls under). */
const HEAD_HEIGHT = '--onoko-table-head-height';

/** CSS variable of the width of the scrolling area of a table without its scrollbar (what the rows across it keep in view). */
const VISIBLE_WIDTH = '--onoko-table-visible-width';

/**
 * Whether a scroll moves a scrolling area in the window: the page or one of its parents scrolled, not the area itself
 * (its rows) nor something beside it.
 * @param {EventTarget | null} target What scrolled.
 * @param {HTMLElement} scroller Scrolling area of the table.
 * @returns {boolean} Moved.
 */
export function movesArea(target: EventTarget | null, scroller: HTMLElement): boolean {
  if (target === scroller) return false;
  if (target === null || target === scroller.ownerDocument) return true;
  return typeof (target as Node).contains === 'function' && (target as Node).contains(scroller);
}

/**
 * Keeps the header of a table just under its bar (`tableBar`) while the page scrolls: the bar sticks at the top of the
 * page (or of the panel) and the scrolling area of the table passes under it; its header then goes down its area by
 * what the bar hides of it (`headShift`). Measured again when the page or a parent of the area scrolls (`movesArea`),
 * or when the window, the bar or the area change size. Publishes the height of the header on the area too (keyboard
 * focus scrolls the rows under it, `--onoko-table-head-height`), with or without bar, and its visible width (the content
 * of the rows across the table stays in view while it scrolls sideways, `--onoko-table-visible-width`).
 * @param {HTMLElement | null} scroller Scrolling area of the table (null: none yet, or no table: its empty state).
 * @returns {void}
 */
export function useStickyHead(scroller: HTMLElement | null): void {
  useLayoutEffect(() => {
    if (!scroller) return;
    const barElement = tableBar(scroller);
    const head = scroller.querySelector('thead');
    let frame = 0;
    let shown = -1;
    let headShown = -1;
    let widthShown = -1;
    /**
     * Measures the bar, the area and the header, and writes what changed.
     * @returns {void}
     */
    const update = () => {
      frame = 0;
      const headHeight = Math.round(head?.getBoundingClientRect().height ?? 0);
      if (headHeight !== headShown) {
        headShown = headHeight;
        scroller.style.setProperty(HEAD_HEIGHT, `${headHeight}px`);
      }
      if (scroller.clientWidth !== widthShown) {
        widthShown = scroller.clientWidth;
        scroller.style.setProperty(VISIBLE_WIDTH, `${widthShown}px`);
      }
      if (!barElement) return;
      const area = scroller.getBoundingClientRect();
      const shift = headShift({ barBottom: barElement.getBoundingClientRect().bottom, top: area.top, height: area.height, headHeight });
      if (shift === shown) return;
      shown = shift;
      if (shift) scroller.style.setProperty(HEAD_OFFSET, `${shift}px`);
      else scroller.style.removeProperty(HEAD_OFFSET);
    };
    /**
     * Measures on the next frame, once per frame.
     * @returns {void}
     */
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    /**
     * A scroll that moves the area: measured on the next frame.
     * @param {Event} event Scroll.
     * @returns {void}
     */
    const onScroll = (event: Event) => {
      if (movesArea(event.target, scroller)) schedule();
    };
    update();
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    window.addEventListener('resize', schedule);
    const observer = new ResizeObserver(schedule);
    observer.observe(scroller);
    if (head) observer.observe(head);
    if (barElement) observer.observe(barElement);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('scroll', onScroll, { capture: true });
      window.removeEventListener('resize', schedule);
      observer.disconnect();
      scroller.style.removeProperty(HEAD_OFFSET);
      scroller.style.removeProperty(HEAD_HEIGHT);
      scroller.style.removeProperty(VISIBLE_WIDTH);
    };
  }, [scroller]);
}
