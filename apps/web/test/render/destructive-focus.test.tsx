import { Modal } from '@mantine/core';
import { act, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DestructiveActions } from '../../src/components/dialogs/DestructiveActions';
import { Themed } from './themed';

// A destructive dialog opens with « Annuler » focused (`docs/ux.md`): Enter right after it opened deletes nothing.

/**
 * A destructive dialog opened, its confirmation waiting for a choice or not.
 * @param {{ disabled: boolean }} props The confirmation waits.
 * @returns {JSX.Element} Dialog.
 */
function Dialog({ disabled }: { disabled: boolean }) {
  const [waiting, setWaiting] = useState(disabled);
  return (
    <Modal opened onClose={() => undefined} title="Supprimer la tâche" transitionProps={{ duration: 0 }}>
      <button type="button" onClick={() => setWaiting(false)}>
        Choisir
      </button>
      <DestructiveActions onConfirm={vi.fn()} onCancel={vi.fn()} disabled={waiting} />
    </Modal>
  );
}

/**
 * Lets the dialog put its first focus (its timers run at once).
 * @returns {void}
 */
const opened = () => act(() => vi.runAllTimers());

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('the focus of a destructive dialog', () => {
  it('« Annuler » focused when it opens', () => {
    render(<Dialog disabled={false} />, { wrapper: Themed });
    opened();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Annuler' }));
  });

  it('the confirmation enabled later does not take the focus', () => {
    render(<Dialog disabled />, { wrapper: Themed });
    opened();
    act(() => screen.getByRole('button', { name: 'Choisir' }).click());
    opened();
    expect(document.activeElement).not.toBe(screen.getByRole('button', { name: 'Supprimer' }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Annuler' }));
  });
});
