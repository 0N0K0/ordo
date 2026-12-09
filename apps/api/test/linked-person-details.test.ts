import { readReminders } from '@ordo/shared';
import { describe, expect, it } from 'vitest';
import { linkedPersonDetails } from '../src/services/core/person-details';

// A member linked to a relation or a contact (`docs/business-rules/cross-cutting/people.md`, « Lien d'un
// contributeur »): each detail moves when the target has none of its own, the others are lost.

/** Details of the member Paul. */
const PAUL = {
  birthDate: '1990-03-03',
  birthdayReminders: [{ before: null, at: '09:00', days: 1 }],
  emails: [
    { label: '', address: 'paul@x.fr' },
    { label: 'Travail', address: 'paul@travail.fr' },
  ],
  phones: [{ label: 'Mobile', number: '0600000000' }],
};

/** A person without any details. */
const EMPTY = { birthDate: null, birthdayReminders: [], emails: [], phones: [] };

describe('linkedPersonDetails', () => {
  it('moves everything to a relation without details, nothing lost', () => {
    const { relation, contact, lost } = linkedPersonDetails(PAUL, { kind: 'RELATION', row: EMPTY });
    expect(contact).toEqual({});
    expect(relation).toEqual({ birthDate: PAUL.birthDate, birthdayReminders: readReminders(PAUL.birthdayReminders), emails: PAUL.emails, phones: PAUL.phones });
    expect(lost).toBeNull();
  });

  it('loses each detail the relation already has, moves the others', () => {
    const relation = { ...EMPTY, birthDate: '1991-01-01', emails: [{ label: '', address: 'p@d.fr' }] };
    const { relation: moved, lost } = linkedPersonDetails(PAUL, { kind: 'RELATION', row: relation });
    expect(moved).toEqual({ birthdayReminders: readReminders(PAUL.birthdayReminders), phones: PAUL.phones });
    expect(lost).toEqual({ birthDate: '1990-03-03', birthdayReminders: 0, emails: ['paul@x.fr', 'paul@travail.fr'], phones: [] });
  });

  it('gives a contact without email the first address and its phones; loses the birth date, the reminders, the other addresses', () => {
    const { relation, contact, lost } = linkedPersonDetails(PAUL, { kind: 'CONTACT', email: null, phones: [] });
    expect(relation).toEqual({});
    // The first address alone, without its label.
    expect(contact).toEqual({ email: 'paul@x.fr', phones: PAUL.phones });
    expect(lost).toEqual({ birthDate: '1990-03-03', birthdayReminders: 1, emails: ['paul@travail.fr'], phones: [] });
  });

  it('loses every address and phone of a contact that has its own', () => {
    const { contact, lost } = linkedPersonDetails({ ...EMPTY, emails: PAUL.emails, phones: PAUL.phones }, { kind: 'CONTACT', email: 'paul.d@client.fr', phones: [{ label: '', number: '0100000000' }] });
    expect(contact).toEqual({});
    expect(lost).toEqual({ birthDate: null, birthdayReminders: 0, emails: ['paul@x.fr', 'paul@travail.fr'], phones: ['0600000000'] });
  });

  it('loses nothing for a member without details', () => {
    expect(linkedPersonDetails(EMPTY, { kind: 'CONTACT', email: 'a@b.fr', phones: [{ label: '', number: '0100000000' }] })).toEqual({ relation: {}, contact: {}, lost: null });
    expect(linkedPersonDetails(EMPTY, { kind: 'RELATION', row: PAUL })).toEqual({ relation: {}, contact: {}, lost: null });
  });
});
