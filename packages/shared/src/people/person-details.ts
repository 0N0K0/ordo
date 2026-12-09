import { z } from 'zod';
import { birthdayRemindersSchema } from '../dates/reminders';
import { birthDateSchema } from './birthdays';
import { emailsSchema, phonesSchema } from './contact';

/**
 * Details of a member of the team or household (« Moi » included) or of a relation: birth date (year optional),
 * reminders of its birthday, email addresses (several) and phone numbers (the shape of the phones of the clients and
 * their contacts). Another contributor has none of its own: its details are those of what it is linked to
 * (`CONTRIBUTOR_LINKS`).
 */
const personDetailsShape = {
  birthDate: birthDateSchema,
  birthdayReminders: birthdayRemindersSchema,
  emails: emailsSchema,
  phones: phonesSchema,
};

/** Details of a person, all given (a new person, a relation saved whole). */
export const personDetailsSchema = z.object(personDetailsShape);
export type PersonDetailsInput = z.input<typeof personDetailsSchema>;

/** Details of a person changed: omitted fields are left unchanged. */
export const personDetailsChangesSchema = personDetailsSchema.partial();

/**
 * Details on the row of a contributor (a member, or one linked to nothing that kept them) erased when it is linked to
 * a relation or a contact that already has its own (or cannot hold them: a contact has no birth date, no reminders, a
 * single email address); the API sends them with its refusal (CONFIRMATION_REQUIRED, extension `lost.details`) until
 * confirmed.
 */
export interface LostPersonDetails {
  /** Birth date (`YYYY-MM-DD` or `--MM-DD`), or none. */
  birthDate: string | null;
  /** Number of birthday reminders. */
  birthdayReminders: number;
  /** Email addresses. */
  emails: string[];
  /** Phone numbers. */
  phones: string[];
}
