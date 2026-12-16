import { MantineProvider } from '@mantine/core';
import type { ReactNode } from 'react';
import { PanelFlushContext, type PanelFlush } from '../../src/components/panels/panels';

/** A promise settled by the test, when it chooses. */
export interface Deferred<T = unknown> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (error: unknown) => void;
}

/**
 * A promise settled by the test (a save that answers when the test says so).
 * @returns {Deferred<T>} Promise and its settling.
 */
export function deferred<T = unknown>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

/**
 * A side panel as `SidePanel` gives it to its content: the flushes registered by its content (`usePanelFlush`), and its
 * closing (every flush run; false when one finds an invalid field, the panel then staying open).
 * @returns {{ wrapper: (props: { children: ReactNode }) => JSX.Element, close: () => boolean }} Wrapper of the content and closing.
 */
export function sidePanel() {
  const flushes = new Set<PanelFlush>();
  /**
   * Registers a flush of the content.
   * @param {PanelFlush} flush Flush.
   * @returns {() => void} Unregistration.
   */
  const register = (flush: PanelFlush) => {
    flushes.add(flush);
    return () => {
      flushes.delete(flush);
    };
  };
  /**
   * Content of the panel, in the theme.
   * @param {{ children: ReactNode }} props Content.
   * @returns {JSX.Element} Wrapped content.
   */
  const wrapper = ({ children }: { children: ReactNode }) => (
    <MantineProvider>
      <PanelFlushContext.Provider value={register}>{children}</PanelFlushContext.Provider>
    </MantineProvider>
  );
  return { wrapper, close: () => [...flushes].map((flush) => flush()).every(Boolean) };
}
