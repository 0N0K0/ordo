import { describe, expect, it } from 'vitest';
import { mailsForGoodRisks, restoredMailsMessage, trashedMailsMessage } from '../src/features/mail/lib/mail-format';
import { shownKeptMails } from '../src/features/mail/lib/mail-list';

// Deleting mails for good is confirmed (`docs/features/resources/mail.md`): what goes for good, what goes to the trash,
// and the comments lost.

describe('mailsForGoodRisks', () => {
  it('tells the mails deleted for good, without comments when none', () => {
    const risks = mailsForGoodRisks(1, 1, 0);
    expect(risks).toContain('1 mail sera supprimé définitivement');
    expect(risks).not.toContain('commentaire');
    expect(risks).not.toContain('autre');
  });

  it('counts the comments lost', () => {
    expect(mailsForGoodRisks(3, 3, 2)).toContain('2 commentaires seront aussi supprimés.');
    expect(mailsForGoodRisks(3, 3, 1)).toContain('1 commentaire sera aussi supprimé.');
  });

  it('tells the others moved to the trash', () => {
    expect(mailsForGoodRisks(3, 2, 0)).toContain('L’autre sera placé dans la corbeille.');
    expect(mailsForGoodRisks(5, 2, 0)).toContain('Les 3 autres seront placés dans la corbeille.');
  });
});

describe('trashedMailsMessage', () => {
  it('tells the mails moved to the trash', () => {
    expect(trashedMailsMessage(1, 1)).toBe('Mail mis à la corbeille.');
    expect(trashedMailsMessage(3, 3)).toBe('3 mails mis à la corbeille.');
  });

  it('tells those « Annuler » cannot put back', () => {
    expect(trashedMailsMessage(3, 1)).toBe('3 mails mis à la corbeille. 2 mails sans identifiant ne peuvent pas être remis par « Annuler ».');
    expect(trashedMailsMessage(1, 0)).toContain('1 mail sans identifiant ne peut pas');
  });
});

describe('restoredMailsMessage', () => {
  it('tells the mails put back', () => {
    expect(restoredMailsMessage(1, 1)).toEqual({ complete: true, message: 'Mail remis dans son dossier.' });
    expect(restoredMailsMessage(2, 2)).toEqual({ complete: true, message: '2 mails remis dans leur dossier.' });
  });

  it('tells a partial put back', () => {
    expect(restoredMailsMessage(1, 3)).toEqual({ complete: false, message: '1 mail remis dans son dossier ; 2 mails n’étaient plus dans la corbeille.' });
    expect(restoredMailsMessage(0, 1).complete).toBe(false);
  });
});

describe('shownKeptMails', () => {
  const copies = [
    { id: 'a', subject: 'Devis cuisine', from: [{ name: 'Élodie Martin', address: 'elodie@example.org' }], to: [] },
    { id: 'b', subject: 'Facture', from: [{ address: 'compta@example.org' }], to: [{ name: null, address: 'moi@example.org' }] },
  ];

  it('narrows them by the quick search, in the subject and the correspondents, without case nor accents', () => {
    expect(shownKeptMails(copies, { text: '', advanced: false, done: 'all' }).map((copy) => copy.id)).toEqual(['a', 'b']);
    expect(shownKeptMails(copies, { text: 'elodie', advanced: false, done: 'all' }).map((copy) => copy.id)).toEqual(['a']);
    expect(shownKeptMails(copies, { text: 'FACT', advanced: false, done: 'all' }).map((copy) => copy.id)).toEqual(['b']);
    expect(shownKeptMails(copies, { text: 'moi@', advanced: false, done: 'all' }).map((copy) => copy.id)).toEqual(['b']);
  });

  it('shows none during an advanced search or with a done filter', () => {
    expect(shownKeptMails(copies, { text: '', advanced: true, done: 'all' })).toEqual([]);
    expect(shownKeptMails(copies, { text: '', advanced: false, done: 'todo' })).toEqual([]);
  });
});
