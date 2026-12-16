import type { MantineSize } from '@mantine/core';
import { modals } from '@mantine/modals';
import { createElement, type ReactNode } from 'react';
import { InDialogContext } from '../dialogs/in-dialog';

let count = 0;

/**
 * Opens a modal (a confirmation, a question, a sub-form of a field, the read preview of an item of the calendar: forms
 * go in the side panel), given a function closing it. Its buttons (`FormActions`, `DestructiveActions`) go to its footer, always visible (`InDialogContext`).
 * @param {ReactNode} title Title of the modal.
 * @param {(close: () => void) => ReactNode} render Content, given its closing.
 * @param {{ size?: MantineSize | string, onClose?: () => void }} [options] Width, and what follows its closing (by its content, Escape or a click outside). Optional.
 * @returns {() => void} Closes the modal.
 */
export function openModal(title: ReactNode, render: (close: () => void) => ReactNode, options: { size?: MantineSize | string; onClose?: () => void } = {}): () => void {
  const modalId = `modal-${++count}`;
  const close = () => modals.close(modalId);
  // eslint-disable-next-line no-restricted-syntax -- openModal itself.
  modals.open({ modalId, title, size: options.size, onClose: options.onClose, children: createElement(InDialogContext.Provider, { value: true }, render(close)) });
  return close;
}

/**
 * Closes every modal (a preview of the calendar): the page changes for something they would hide.
 * @returns {void}
 */
export function closeModals(): void {
  modals.closeAll();
}
