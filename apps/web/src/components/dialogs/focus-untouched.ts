/**
 * Whether the focus in a dialog is still where nobody moved it: on nothing, on the page body, on the dialog itself,
 * or where the dialog put it when it opened. A button enabled late (what it waited for is loaded) takes the focus only
 * then: one the user moved (Tab to a choice) stays where it is.
 * @param {Element | null} active Element focused now (`document.activeElement`).
 * @param {{ body: Element, dialog: Element | null, opening: Element | null | undefined }} places Body of the page, the dialog, where the focus was once it opened (undefined: not read yet).
 * @returns {boolean} Untouched.
 */
export function focusUntouched(active: Element | null, { body, dialog, opening }: { body: Element; dialog: Element | null; opening: Element | null | undefined }): boolean {
  return active === null || active === body || (dialog !== null && active === dialog) || opening === undefined || active === opening;
}
