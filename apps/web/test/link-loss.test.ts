import { CARD } from '@ordo/shared';
import { describe, expect, it } from 'vitest';
import { linkLossDialog, lostDetailsText } from '../src/features/people/lib/link-loss';

// A member linked to a relation or a contact (`docs/features/activities/tasks.md`, contributors): the details it erases
// are confirmed first, with the occurrences lost in the same question.

/** Details lost: a birth date, two reminders, two addresses, a phone. */
const DETAILS = { birthDate: '1990-03-03', birthdayReminders: 2, emails: ['paul@x.fr', 'paul@travail.fr'], phones: ['0600000000'] };

describe('lostDetailsText', () => {
  it('lists every detail lost', () => {
    expect(lostDetailsText(DETAILS)).toBe('date de naissance 3 mars 1990 ; 2 rappels d’anniversaire ; paul@x.fr, paul@travail.fr ; 0600000000');
  });

  it('leaves out what is not lost (a birth date without year: day and month)', () => {
    expect(lostDetailsText({ birthDate: '--03-03', birthdayReminders: 1, emails: [], phones: [] })).toBe('date de naissance 3 mars ; 1 rappel d’anniversaire');
    expect(lostDetailsText({ birthDate: '--03-01', birthdayReminders: 0, emails: [], phones: [] })).toBe('date de naissance 1er mars');
    expect(lostDetailsText({ birthDate: null, birthdayReminders: 0, emails: ['paul@x.fr'], phones: [] })).toBe('paul@x.fr');
  });
});

describe('linkLossDialog', () => {
  it('tells the details erased, without occurrences when none', () => {
    const dialog = linkLossDialog({ details: DETAILS, times: 0, comments: 0 });
    expect(dialog.title).toBe('Coordonnées effacées');
    expect(dialog.confirmLabel).toBe('Effacer et lier');
    expect(dialog.risks).toBe(
      `Les coordonnées du contributeur passent à la ${CARD} liée, sauf celles qu’elle a déjà ou ne peut pas tenir, qui seront effacées : date de naissance 3 mars 1990 ; 2 rappels d’anniversaire ; paul@x.fr, paul@travail.fr ; 0600000000.`,
    );
  });

  it('appends the occurrences lost', () => {
    const dialog = linkLossDialog({ details: DETAILS, times: 0, comments: 2 });
    expect(dialog.risks).toContain('qui seront effacées : date de naissance');
    expect(dialog.risks).toMatch(/Des occurrences disparaissent aussi et ne reviendront pas\. 2 commentaires seront aussi supprimés\.$/);
  });

  it('falls back on the occurrences question without details', () => {
    const dialog = linkLossDialog({ times: 0, comments: 1 });
    expect(dialog.title).toBe('Occurrences supprimées');
    expect(dialog.confirmLabel).toBe('Supprimer et enregistrer');
    expect(dialog.risks).toContain('1 commentaire sera aussi supprimé.');
  });
});
