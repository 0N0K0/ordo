import { normalizedReminders, personDetailsChangesSchema, type ReminderFields } from '@ordo/shared';
import type { z } from 'zod';
import { parseInput } from '../../graphql/errors';
import { toJson } from './json';

/** Details of a person as GraphQL takes them: any field may be omitted (left unchanged) or null. */
export interface PersonDetailsFields {
  birthDate?: string | null;
  birthdayReminders?: ReminderFields[] | null;
  /** [{ label, address }], checked here. */
  emails?: unknown;
  /** [{ label, number }], checked here. */
  phones?: unknown;
}

/**
 * Details of a contributor or a relation as Prisma stores them, from what is sent: birth date (`YYYY-MM-DD`
 * or `--MM-DD`), birthday reminders sorted and without duplicates, email addresses, phones. Omitted fields are left out (left
 * unchanged); a null list is empty.
 * @param {PersonDetailsFields} input Details sent.
 * @returns {object} Prisma data.
 */
export function personDetailsData(input: PersonDetailsFields) {
  const parsed: z.output<typeof personDetailsChangesSchema> = parseInput(personDetailsChangesSchema, {
    birthDate: input.birthDate,
    emails: input.emails === null ? [] : input.emails,
    birthdayReminders: input.birthdayReminders === null ? [] : input.birthdayReminders,
    phones: input.phones === null ? [] : input.phones,
  });
  return {
    ...(parsed.birthDate !== undefined && { birthDate: parsed.birthDate }),
    ...(parsed.emails && { emails: toJson(parsed.emails) }),
    ...(parsed.birthdayReminders && { birthdayReminders: toJson(normalizedReminders(parsed.birthdayReminders)) }),
    ...(parsed.phones && { phones: toJson(parsed.phones) }),
  };
}

/** Details of a person as they are read from its row (a member's, a relation's). */
export const PERSON_DETAILS_SELECT = { birthDate: true, birthdayReminders: true, emails: true, phones: true } as const;

/** Details of a person as stored on its row. */
export interface StoredPersonDetails {
  birthDate: string | null;
  birthdayReminders: unknown;
  emails: unknown;
  phones: unknown;
}

/**
 * Details of a person moved from one row to another (a member become a relation, or the reverse): the data written on
 * the row they go to, and on the row they leave (emptied: one person, one place of its details).
 * @param {StoredPersonDetails} row Row they leave.
 * @returns {{ moved: object, emptied: object }} Prisma data of each row.
 */
export function movedPersonDetails(row: StoredPersonDetails) {
  return {
    moved: { birthDate: row.birthDate, birthdayReminders: toJson(row.birthdayReminders ?? []), emails: toJson(row.emails ?? []), phones: toJson(row.phones ?? []) },
    emptied: { birthDate: null, birthdayReminders: toJson([]), emails: toJson([]), phones: toJson([]) },
  };
}
