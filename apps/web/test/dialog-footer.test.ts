import { describe, expect, it } from 'vitest';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MantineProvider } from '@mantine/core';
import { FormActions } from '../src/components/dialogs/FormActions';
import { InDialogContext } from '../src/components/dialogs/in-dialog';
import footer from '../src/components/dialogs/DialogFooter.module.css';

/**
 * Markup of a tree in the theme of the app, in a dialog or a panel or not.
 * @param {ReactNode} node Tree.
 * @param {boolean} inDialog In a modal or a panel.
 * @returns {string} HTML.
 */
const html = (node: ReactNode, inDialog: boolean) => renderToStaticMarkup(createElement(MantineProvider, null, createElement(InDialogContext.Provider, { value: inDialog }, node)));

describe('FormActions in a dialog or a panel', () => {
  it('goes to the sticky footer in a modal or a panel, not out of them nor as an edit in place', () => {
    const actions = createElement(FormActions, { onCancel: () => undefined });
    expect(html(actions, true)).toContain(`class="${footer.footer}"`);
    expect(html(actions, false)).not.toContain(`class="${footer.footer}"`);
    expect(html(createElement(FormActions, { onCancel: () => undefined, size: 'xs' }), true)).not.toContain(`class="${footer.footer}"`);
  });

  it('shows the secondary actions on the left, after the danger ones, before « Annuler » and the action', () => {
    const markup = html(
      createElement(FormActions, {
        onCancel: () => undefined,
        submitLabel: 'Ajouter',
        danger: createElement('span', null, 'Supprimer'),
        secondary: createElement('span', null, 'Tester la connexion'),
      }),
      true,
    );
    const order = ['Supprimer', 'Tester la connexion', 'Annuler', 'Ajouter'].map((label) => markup.indexOf(label));
    expect(order.every((index) => index >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it('keeps a lone secondary action without « Annuler » nor submit (a panel saved field by field)', () => {
    const markup = html(createElement(FormActions, { submitLabel: null, secondary: createElement('span', null, 'Tester la connexion') }), true);
    expect(markup).toContain('Tester la connexion');
    expect(markup).not.toContain('Annuler');
    expect(markup).not.toContain('type="submit"');
  });
});
