import { createContext } from 'react';

/** A repetition modal opened by « Modifier les exceptions »: its exceptions list scrolls into view once shown. */
export const ExceptionsFocusContext = createContext(false);

/**
 * Day of the exception an action of an occurrence opens the exceptions modal on (« Annuler », « Modifier la date »):
 * its card starts unfolded, its « Motif » and what it changes in view; none: all folded at first.
 */
export const OpenedExceptionContext = createContext<string | null>(null);
