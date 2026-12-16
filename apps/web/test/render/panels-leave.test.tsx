import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { closeUnlockedPanels, openFormPanel, usePanelFlush, useOpenPanels } from '../../src/components/panels/panels';
import { SidePanelHost } from '../../src/components/panels/SidePanel';
import { Themed } from './themed';

// The panels closed for another page (`closeUnlockedPanels`, a timer launched on the page « Alarmes »): what they hold
// saved first, as by their close button; a field invalid keeps them open (nothing typed lost in silence); a panel only
// its content closes (`locked`) stays.

/**
 * Content of a panel holding a field not saved yet, valid or not.
 * @param {{ valid: boolean, save: () => void }} props Whether the field is valid, and its save.
 * @returns {JSX.Element} Content.
 */
function Held({ valid, save }: { valid: boolean; save: () => void }) {
  usePanelFlush(() => {
    if (valid) save();
    return valid;
  });
  return <p>Contenu</p>;
}

/**
 * Number of the panels open.
 * @returns {JSX.Element} Count.
 */
function Count() {
  return <output>{useOpenPanels().length}</output>;
}

/**
 * The host of the panels and their count.
 * @returns {JSX.Element} App.
 */
function App() {
  return (
    <Themed>
      <SidePanelHost />
      <Count />
    </Themed>
  );
}

/** Closings of the panels opened by a test. */
const closings: (() => void)[] = [];

/**
 * Opens a panel, closed after the test.
 * @param {Parameters<typeof openFormPanel>} args Arguments of `openFormPanel`.
 * @returns {void}
 */
const open = (...args: Parameters<typeof openFormPanel>) => {
  closings.push(openFormPanel(...args));
};

afterEach(() => {
  // Panels left open by a test closed (the store of the panels outlives a render).
  act(() => closings.splice(0).forEach((close) => close()));
});

describe('closing the panels for another page', () => {
  it('saved first, then closed; a locked one stays', () => {
    const save = vi.fn();
    render(<App />);
    act(() => {
      open('Tâche', () => <Held valid save={save} />);
      open('Mail', () => <p>Rédaction</p>, { locked: true });
    });
    let closed = false;
    act(() => {
      closed = closeUnlockedPanels();
    });
    expect(closed).toBe(true);
    expect(save).toHaveBeenCalled();
    expect(screen.getByRole('status').textContent).toBe('1');
    expect(screen.getByText('Rédaction')).toBeTruthy();
  });

  it('a field invalid: kept open, nothing closed', () => {
    render(<App />);
    act(() => {
      open('Tâche', () => <Held valid={false} save={vi.fn()} />);
    });
    let closed = true;
    act(() => {
      closed = closeUnlockedPanels();
    });
    expect(closed).toBe(false);
    expect(screen.getByRole('status').textContent).toBe('1');
    expect(screen.getByText('Contenu')).toBeTruthy();
  });
});
