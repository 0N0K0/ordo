import { z } from 'zod';
import { normalize } from '../core/text';
import { personNameSchema } from '../core/rules';
import { contributorLinkSchema } from './contributor-link';

/** Most characters of a mention handle (as GitHub logins). */
// eslint-disable-next-line no-restricted-syntax -- the maximum itself.
export const HANDLE_MAX = 39;

/** Identifier used in @mentions: lowercase letters, digits, "-" and "_". */
export const handleSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2, 'Au moins 2 caractères.')
  .max(HANDLE_MAX, `${HANDLE_MAX} caractères maximum.`)
  .regex(/^[a-z0-9](?:[a-z0-9_-]*[a-z0-9])?$/, 'Lettres, chiffres, « - » et « _ » ; ni au début ni à la fin pour « - » et « _ ».');

/**
 * Suggests a mention handle from a name ("Noémie Koelblen" → "noemie-koelblen").
 * @param {string} name Contributor name.
 * @returns {string} Handle candidate.
 */
export function suggestHandle(name: string): string {
  return (
    normalize(name)
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, HANDLE_MAX)
      // Trimmed after the cut too: a handle never ends with « - ».
      .replace(/^-+|-+$/g, '')
  );
}

/** A contributor: name, mention handle and its details (birth date, birthday reminders, email addresses, phones). */
export const contributorFormSchema = z.object({
  name: personNameSchema,
  handle: handleSchema,
  /** What its details come from (membership, relation, contact, nothing). */
  link: contributorLinkSchema,
});
export type ContributorFormValues = z.input<typeof contributorFormSchema>;
