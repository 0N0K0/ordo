import { normalizedReminders, personDetailsChangesSchema, readEmails, readPhones, readReminders, type LostPersonDetails, type Phone, type ReminderFields } from '@ordo/shared';
import type { z } from 'zod';
import { parseInput } from '../../graphql/errors';
import { toJson } from './json';
import type { Prisma } from '../../generated/prisma/client';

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

/** Columns of the details of a person on its row (a member's, a relation's): birth date, birthday reminders, email addresses, phones. */
export type PersonDetailsData = Pick<Prisma.ContributorUncheckedUpdateInput & Prisma.TreasuryRelationUncheckedUpdateInput, 'birthDate' | 'birthdayReminders' | 'emails' | 'phones'>;

/** Details of a person as they are read from its row (a member's, a relation's). */
export const PERSON_DETAILS_SELECT = { birthDate: true, birthdayReminders: true, emails: true, phones: true } as const;

/** Details of a person as stored on its row. */
export interface StoredPersonDetails {
  birthDate: string | null;
  birthdayReminders: unknown;
  emails: unknown;
  phones: unknown;
}

/** Details of a row emptied (Prisma data): one person, one place of its details. */
export const EMPTY_PERSON_DETAILS = { birthDate: null, birthdayReminders: toJson([]), emails: toJson([]), phones: toJson([]) };

/**
 * Details of a person moved from one row to another (a member become a relation, or the reverse): the data written on
 * the row they go to, and on the row they leave (emptied: one person, one place of its details).
 * @param {StoredPersonDetails} row Row they leave.
 * @returns {{ moved: object, emptied: object }} Prisma data of each row.
 */
export function movedPersonDetails(row: StoredPersonDetails) {
  return {
    moved: { birthDate: row.birthDate, birthdayReminders: toJson(row.birthdayReminders ?? []), emails: toJson(row.emails ?? []), phones: toJson(row.phones ?? []) },
    emptied: EMPTY_PERSON_DETAILS,
  };
}

/** What a contributor is linked to, with the details it already has: a relation (all of them), a contact (its single email, its phones). */
export type DetailsTarget = { kind: 'RELATION'; row: StoredPersonDetails } | { kind: 'CONTACT'; email: string | null; phones: unknown };

/**
 * Details on the row of a contributor (a member, or one linked to nothing that kept them) linked to a relation or a
 * contact: each one moves there when it has none of its own (birth date: none; reminders, email addresses, phones:
 * each list when the target's is empty; a contact takes the first address as its single email when it has none,
 * without its label: a contact's email has none); the others are lost (the target has its own, or cannot hold them: a
 * contact has no birth date, no reminders, a single email). The contributor's row is then emptied (`EMPTY_PERSON_DETAILS`).
 * @param {StoredPersonDetails} own Details stored on the contributor's row.
 * @param {DetailsTarget} target Relation or contact linked.
 * @returns {{ relation: object, contact: { email?: string, phones?: Phone[] }, lost: LostPersonDetails | null }} Prisma
 * data of a relation, changes of a contact (only what moves, empty for the other kind), and what is lost (null: nothing).
 */
export function linkedPersonDetails(own: StoredPersonDetails, target: DetailsTarget) {
  const reminders = readReminders(own.birthdayReminders);
  const emails = readEmails(own.emails);
  const phones = readPhones(own.phones);
  const lost: LostPersonDetails = { birthDate: null, birthdayReminders: 0, emails: [], phones: [] };
  const relation: { birthDate?: string; birthdayReminders?: Prisma.InputJsonValue; emails?: Prisma.InputJsonValue; phones?: Prisma.InputJsonValue } = {};
  const contact: { email?: string; phones?: Phone[] } = {};
  const row = target.kind === 'RELATION' ? target.row : null;
  if (own.birthDate) {
    if (row && !row.birthDate) relation.birthDate = own.birthDate;
    else lost.birthDate = own.birthDate;
  }
  if (reminders.length) {
    if (row && !readReminders(row.birthdayReminders).length) relation.birthdayReminders = toJson(reminders);
    else lost.birthdayReminders = reminders.length;
  }
  if (emails.length) {
    const addresses = emails.map((email) => email.address);
    if (row && !readEmails(row.emails).length) relation.emails = toJson(emails);
    else if (target.kind === 'CONTACT' && !target.email) {
      contact.email = addresses[0];
      lost.emails = addresses.slice(1);
    } else lost.emails = addresses;
  }
  if (phones.length) {
    if (row && !readPhones(row.phones).length) relation.phones = toJson(phones);
    else if (target.kind === 'CONTACT' && !readPhones(target.phones).length) contact.phones = phones;
    else lost.phones = phones.map((phone) => phone.number);
  }
  const anyLost = lost.birthDate !== null || lost.birthdayReminders > 0 || lost.emails.length > 0 || lost.phones.length > 0;
  return { relation, contact, lost: anyLost ? lost : null };
}
