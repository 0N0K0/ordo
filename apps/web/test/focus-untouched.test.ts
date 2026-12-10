import { describe, expect, it } from 'vitest';
import { focusUntouched } from '../src/components/dialogs/focus-untouched';

// A confirmation enabled late (`DestructiveActions`, `docs/web/components/dialogs.md`): it takes the focus only when
// nobody moved it since the dialog opened.

/**
 * A stand-in element (only its identity is compared).
 * @param {string} name Name.
 * @returns {Element} Element.
 */
const element = (name: string) => ({ name }) as unknown as Element;

const body = element('body');
const dialog = element('dialog');
const close = element('close');
const choice = element('choice');

describe('focusUntouched', () => {
  it('untouched: on nothing, the body, the dialog, or where it was once the dialog opened', () => {
    for (const active of [null, body, dialog, close]) expect(focusUntouched(active, { body, dialog, opening: close })).toBe(true);
  });

  it('moved by the user (Tab to a choice): left where it is', () => {
    expect(focusUntouched(choice, { body, dialog, opening: close })).toBe(false);
    expect(focusUntouched(choice, { body, dialog: null, opening: body })).toBe(false);
  });

  it('enabled before the place of opening is read: untouched', () => {
    expect(focusUntouched(choice, { body, dialog, opening: undefined })).toBe(true);
  });
});
