import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useStickyHead } from '../../src/components/data-table/table/sticky-head';

// The content of the rows across a table (group headings, add rows, details) stays in view while it scrolls sideways,
// as wide as its scrolling area shows: the area publishes its visible width.

/**
 * Scrolling area of a table, its visible width set (no layout in jsdom).
 * @param {number} width Visible width (pixels, without the scrollbar).
 * @returns {HTMLDivElement} Area.
 */
function scrollerOf(width: number): HTMLDivElement {
  const scroller = document.createElement('div');
  Object.defineProperty(scroller, 'clientWidth', { configurable: true, value: width });
  document.body.append(scroller);
  return scroller;
}

describe('useStickyHead', () => {
  it('publishes the visible width of the scrolling area, and removes it with the table', () => {
    const scroller = scrollerOf(640);
    const { unmount } = renderHook(() => useStickyHead(scroller));
    expect(scroller.style.getPropertyValue('--onoko-table-visible-width')).toBe('640px');
    unmount();
    expect(scroller.style.getPropertyValue('--onoko-table-visible-width')).toBe('');
    scroller.remove();
  });
});
