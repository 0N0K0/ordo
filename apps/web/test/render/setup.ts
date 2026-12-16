import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

// Rendering tests (`test/render/`, jsdom): what the browser gives Mantine and that jsdom lacks, and a clean page after
// each test. The calls of the mocks are cleared after each test, not their implementations: a test that gives a mock
// a behaviour of its own uses `mockImplementationOnce` / `mockReturnValueOnce` (nothing leaks to the next test).

Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false,
  }),
});

/** A ResizeObserver that never reports (no layout in jsdom). */
class ResizeObserverStub {
  /**
   * Starts observing (nothing to report).
   * @returns {void}
   */
  observe() {}
  /**
   * Stops observing an element.
   * @returns {void}
   */
  unobserve() {}
  /**
   * Stops observing.
   * @returns {void}
   */
  disconnect() {}
}
window.ResizeObserver ??= ResizeObserverStub;
window.HTMLElement.prototype.scrollIntoView ??= () => undefined;

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
