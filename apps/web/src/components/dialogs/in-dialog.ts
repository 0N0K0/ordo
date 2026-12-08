import { createContext } from 'react';

/**
 * Whether the content is in a dialog or a panel that scrolls (a modal, the side panel, the settings sidebar): its
 * buttons go to its footer, always visible (`DialogFooter`). Given by `openModal`, the repetition modal, `SidePanel` and
 * `PageSettings`.
 */
export const InDialogContext = createContext(false);
