import { contactName, contributorLinkSchema, readEmails, readPhones, readReminders, type ContributorLinkInput, type ContributorLinkKind, type LabelledEmail, type LostPersonDetails, type Phone, type Reminder } from '@ordo/shared';
import { inTransaction, prisma } from '../../db';
import type { Prisma } from '../../generated/prisma/client';
import { clientError, fieldError, orNotFound, parseField } from '../../graphql/errors';
import { assertNotArchived, type ArchivableKind, type ArchiveTargets } from '../core/archive';
import { isMember } from './members';
import { NO_PEOPLE_SETTLER, peopleChanges, personChange, type PeopleChange, type PeopleChangeSettler } from '../calendar/birthdays';
import { NOTHING_AFTER, refusedLoss, type OccurrenceLoss } from '../core/occurrence-rows';
import { EMPTY_PERSON_DETAILS, linkedPersonDetails, PERSON_DETAILS_SELECT, type StoredPersonDetails } from '../core/person-details';
import { updateClientContact } from '../accounting/client-parties';

/** What a contributor's link and its details are read from: its membership, its relation, its contact. */
export const CONTRIBUTOR_LINK_SELECT = {
  id: true,
  teamMember: true,
  userId: true,
  contactId: true,
  ...PERSON_DETAILS_SELECT,
  treasuryRelations: { select: { id: true, name: true, ...PERSON_DETAILS_SELECT } },
  contact: { select: { firstName: true, lastName: true, email: true, phones: true, client: { select: { name: true } } } },
} satisfies Prisma.ContributorSelect;

/** A contributor with what its link and its details are read from. */
export type LinkedContributor = Prisma.ContributorGetPayload<{ select: typeof CONTRIBUTOR_LINK_SELECT }>;

/** Details of a contributor, those of what it is linked to. */
export interface ContributorDetails {
  link: ContributorLinkKind;
  relationId: string | null;
  contactId: string | null;
  /** Name of the relation, or of the contact with its client (« Prénom Nom · Client »); none for a member or nothing. */
  linkName: string | null;
  birthDate: string | null;
  birthdayReminders: Reminder[];
  emails: LabelledEmail[];
  phones: Phone[];
}

/**
 * Link of a contributor and the details that apply to it: a member's own (stored on its row), its relation's, its
 * contact's (its single email, its phones, no birthday), or none. Linked to a relation or a contact, its row has no
 * details; linked to nothing, it may keep them, unused (a former member: `keptPersonDetails`).
 * @param {LinkedContributor} contributor Contributor (`CONTRIBUTOR_LINK_SELECT`).
 * @returns {ContributorDetails} Link and details.
 */
export function contributorDetails(contributor: LinkedContributor): ContributorDetails {
  /**
   * Details read from a row.
   * @param {{ birthDate: string | null, birthdayReminders: unknown, emails: unknown, phones: unknown }} row Member or relation.
   * @returns {Pick<ContributorDetails, 'birthDate' | 'birthdayReminders' | 'emails' | 'phones'>} Details.
   */
  const of = (row: { birthDate: string | null; birthdayReminders: unknown; emails: unknown; phones: unknown }) => ({
    birthDate: row.birthDate,
    birthdayReminders: readReminders(row.birthdayReminders),
    emails: readEmails(row.emails),
    phones: readPhones(row.phones),
  });
  const none = { relationId: null, contactId: null, linkName: null };
  if (isMember(contributor)) return { link: 'MEMBER', ...none, ...of(contributor) };
  const relation = contributor.treasuryRelations[0];
  if (relation) return { link: 'RELATION', ...none, relationId: relation.id, linkName: relation.name, ...of(relation) };
  const { contact } = contributor;
  if (contact)
    return {
      link: 'CONTACT',
      ...none,
      contactId: contributor.contactId,
      linkName: `${contactName(contact)} · ${contact.client.name}`,
      birthDate: null,
      birthdayReminders: [],
      emails: contact.email ? [{ label: '', address: contact.email }] : [],
      phones: readPhones(contact.phones),
    };
  return { link: 'NONE', ...none, birthDate: null, birthdayReminders: [], emails: [], phones: [] };
}

/**
 * Details a contributor linked to nothing kept on its row (a former member): those its next relation or contact gets
 * (`contributorLink`), listed; none for another link or a row without details.
 * @param {LinkedContributor} contributor Contributor (`CONTRIBUTOR_LINK_SELECT`).
 * @returns {LostPersonDetails | null} Details kept, or none.
 */
export function keptPersonDetails(contributor: LinkedContributor): LostPersonDetails | null {
  if (contributorDetails(contributor).link !== 'NONE') return null;
  const kept: LostPersonDetails = {
    birthDate: contributor.birthDate,
    birthdayReminders: readReminders(contributor.birthdayReminders).length,
    emails: readEmails(contributor.emails).map((email) => email.address),
    phones: readPhones(contributor.phones).map((phone) => phone.number),
  };
  return kept.birthDate || kept.birthdayReminders || kept.emails.length || kept.phones.length ? kept : null;
}

/**
 * Refuses to make a contributor a member or a relation when it is already linked to something else (a contributor
 * is linked to a membership, a relation or a contact, one at most).
 * @param {string} contributorId Contributor.
 * @param {'MEMBER' | 'RELATION'} as What it would become.
 * @param {string | null} [relationId] Relation saved (its own link is no other one). Optional.
 * @returns {Promise<void>}
 */
export async function assertNoOtherLink(contributorId: string, as: 'MEMBER' | 'RELATION', relationId: string | null = null): Promise<void> {
  const contributor = contributorDetails(await orNotFound(prisma.contributor.findUnique({ where: { id: contributorId }, select: CONTRIBUTOR_LINK_SELECT }), 'Contributeur', as === 'RELATION' ? 'contributorId' : undefined));
  const what = as === 'MEMBER' ? 'membre' : 'une relation';
  /**
   * Error of the link refused: under the contributor of a relation, a toast for a member.
   * @param {string} message Message.
   * @returns {Error} Error.
   */
  const refused = (message: string) => (as === 'RELATION' ? fieldError('contributorId', message) : clientError('BAD_USER_INPUT', message));
  if (as === 'RELATION' && contributor.link === 'MEMBER') throw refused('Ce contributeur est membre : il n’est pas une relation.');
  if (as === 'MEMBER' && contributor.link === 'RELATION') throw refused(`Ce contributeur est la relation « ${contributor.linkName} » : il ne peut pas aussi être membre.`);
  if (as === 'RELATION' && contributor.link === 'RELATION' && contributor.relationId !== relationId) throw refused('Ce contributeur est déjà une relation.');
  if (contributor.link === 'CONTACT') throw refused(`Ce contributeur est le contact « ${contributor.linkName} » : il ne peut pas aussi être ${what}.`);
}

/** Question of a link that erases details of the contributor (CONFIRMATION_REQUIRED). */
export const LINK_DETAILS_LOST = 'Les coordonnées du contributeur que la fiche liée a déjà, ou ne peut pas tenir, seront effacées : confirmez pour continuer.';

/**
 * Refusal of a link while the details of the contributor it erases are not confirmed: CONFIRMATION_REQUIRED, extension
 * `lost` with them (`details`), and the occurrences of the routines it makes disappear when there are some (one
 * question for both).
 * @param {LostPersonDetails} details Details lost.
 * @param {OccurrenceLoss | null} occurrences Losses of the occurrences, or none.
 * @returns {Error} Error.
 */
const detailsLossRefused = (details: LostPersonDetails, occurrences: OccurrenceLoss | null) => clientError('CONFIRMATION_REQUIRED', LINK_DETAILS_LOST, { lost: { ...occurrences, details } });

/**
 * Settles a change of the people that may erase details of a contributor: the details unconfirmed and the occurrences
 * the settling makes disappear asked once, together (CONFIRMATION_REQUIRED, `detailsLossRefused`); the details alone
 * asked when nothing else is lost.
 * @param {() => Promise<typeof NOTHING_AFTER>} settle Settling of the birthdays (its own refusal for the occurrences lost).
 * @param {LostPersonDetails | null} unconfirmed Details erased not yet confirmed, or none.
 * @returns {Promise<typeof NOTHING_AFTER>} Work to run once saved.
 */
export async function settledWithDetailsLoss(settle: () => Promise<typeof NOTHING_AFTER>, unconfirmed: LostPersonDetails | null): Promise<typeof NOTHING_AFTER> {
  let after: typeof NOTHING_AFTER;
  try {
    after = await settle();
  } catch (error) {
    const occurrences = unconfirmed ? refusedLoss(error) : null;
    if (occurrences) throw detailsLossRefused(unconfirmed!, occurrences);
    throw error;
  }
  if (unconfirmed) throw detailsLossRefused(unconfirmed, null);
  return after;
}

/**
 * Details a contributor linked to nothing kept on its row (`keptPersonDetails`) handed over to the relation it is
 * linked to from the relation's card: each one the relation has none of (`linkedPersonDetails`), the others lost;
 * none when it kept nothing.
 * @param {string} contributorId Contributor linked.
 * @param {StoredPersonDetails} relation Details of the relation as it is saved.
 * @returns {Promise<Pick<ReturnType<typeof linkedPersonDetails>, 'relation' | 'lost'> | null>} Prisma data of the relation and what is lost, or none.
 */
export async function keptDetailsHandedOver(contributorId: string, relation: StoredPersonDetails) {
  const row = await prisma.contributor.findUniqueOrThrow({ where: { id: contributorId }, select: CONTRIBUTOR_LINK_SELECT });
  if (!keptPersonDetails(row)) return null;
  const { relation: moved, lost } = linkedPersonDetails(row, { kind: 'RELATION', row: relation });
  return { relation: moved, lost };
}

/**
 * Empties the details on a contributor's row, once they went to what it is linked to (one person, one place of its details).
 * @param {string} contributorId Contributor.
 * @returns {Promise<void>}
 */
export async function emptyContributorDetails(contributorId: string): Promise<void> {
  await prisma.contributor.update({ where: { id: contributorId }, data: EMPTY_PERSON_DETAILS });
}

/**
 * Links a contributor to one of a membership of the team or household, a relation, a contact or nothing: the link
 * replaces the one it had (a relation it was loses it). "Moi" always is a member. A relation or a contact is one
 * contributor at most; an archived relation, an archived contact or a contact of an archived client, is not newly
 * chosen. A contributor whose details are on its row (a member, or one linked to nothing that kept them) linked to a
 * relation or a contact gives it its details (`linkedPersonDetails`: each one the target has none of), the others
 * erased once confirmed (`confirmLoss`; unconfirmed: CONFIRMATION_REQUIRED, extension
 * `lost.details`), its row emptied; a contributor leaving a relation or a contact has its row emptied too (a
 * contributor linked to one has no details of its own). Checked first, then settled (the birthday that applies to it moves), then
 * returned as the work that saves it, in one transaction (the caller runs the check in the same one, so that the
 * details of the relation or the contact read are those written over).
 * @param {{ id: string, userId: string | null } | null} contributor Contributor, or none for a new one.
 * @param {ContributorLinkInput} input Link.
 * @param {PeopleChangeSettler} [settle] Run once checked, before it is saved, when the birthdays change. Optional. Default = none.
 * @param {boolean | null} [confirmLoss] Details of the contributor erased are confirmed (the same answer as `settle`'s). Optional. Default = to confirm.
 * @returns {Promise<(contributorId: string) => Promise<void>>} Save of the link, for this contributor (a new one once created).
 */
export async function contributorLink(
  contributor: { id: string; userId: string | null } | null,
  input: ContributorLinkInput,
  settle: PeopleChangeSettler = NO_PEOPLE_SETTLER,
  confirmLoss: boolean | null = false,
): Promise<(contributorId: string) => Promise<void>> {
  const link = parseField('link', contributorLinkSchema, input);
  if (contributor?.userId && link.kind !== 'MEMBER') throw fieldError('link', 'Vous êtes toujours membre de votre équipe ou de votre foyer.');
  const row = contributor ? await prisma.contributor.findUniqueOrThrow({ where: { id: contributor.id }, select: CONTRIBUTOR_LINK_SELECT }) : null;
  const current = row ? contributorDetails(row) : null;
  const relationId = link.kind === 'RELATION' ? link.relationId! : null;
  const contactId = link.kind === 'CONTACT' ? link.contactId! : null;
  // A contributor whose details are on its row (a member, or one linked to nothing that kept them) linked to a
  // relation or a contact: its details go there, those it already has erased. One already linked keeps its own.
  const ownDetails = row && (current!.link === 'MEMBER' || current!.link === 'NONE') && Boolean(relationId || contactId) ? row : null;
  let details: ReturnType<typeof linkedPersonDetails> | null = null;
  if (relationId) {
    const relation = await orNotFound(prisma.treasuryRelation.findUnique({ where: { id: relationId }, select: { contributorId: true, ...PERSON_DETAILS_SELECT } }), 'Relation', 'link.relationId');
    if (relation.contributorId && relation.contributorId !== contributor?.id) throw fieldError('link.relationId', 'Cette relation est déjà liée à un autre contributeur.');
    await assertNotArchived('treasuryRelation', relationId, { keep: current?.relationId, field: 'link.relationId' });
    if (ownDetails) details = linkedPersonDetails(ownDetails, { kind: 'RELATION', row: relation });
  }
  if (contactId) {
    const contact = await orNotFound(
      prisma.clientContact.findUnique({ where: { id: contactId }, select: { clientId: true, email: true, phones: true, contributor: { select: { id: true } } } }),
      'Contact',
      'link.contactId',
    );
    if (contact.contributor && contact.contributor.id !== contributor?.id) throw fieldError('link.contactId', 'Ce contact est déjà lié à un autre contributeur.');
    if (current?.contactId !== contactId) {
      await assertNotArchived('client', contact.clientId, { field: 'link.contactId' });
      await assertNotArchived('clientContact', contactId, { field: 'link.contactId' });
    }
    if (ownDetails) details = linkedPersonDetails(ownDetails, { kind: 'CONTACT', email: contact.email, phones: contact.phones });
  }
  const unconfirmed = details?.lost && !confirmLoss ? details.lost : null;
  const moved = details?.relation ?? {};
  const member = link.kind === 'MEMBER';
  // The birthday that applies to it: its own as a member, its relation's (with the birth date and reminders it takes from the contributor's row).
  const changes: PeopleChange[] = [];
  if (contributor && current) {
    if (member !== (current.link === 'MEMBER')) changes.push(personChange('contributor', contributor.id, { member }));
    if (current.relationId !== relationId) {
      if (current.relationId) changes.push(personChange('relation', current.relationId, { contributorId: null }));
      if (relationId)
        changes.push(
          personChange('relation', relationId, {
            contributorId: contributor.id,
            ...(moved.birthDate !== undefined && { birthDate: moved.birthDate }),
            ...(moved.birthdayReminders !== undefined && { birthdayReminders: moved.birthdayReminders }),
          }),
        );
    }
  }
  const after = await settledWithDetailsLoss(() => (changes.length ? settle(peopleChanges(changes)) : Promise.resolve(NOTHING_AFTER)), unconfirmed);
  const contactChanges = details?.contact ?? {};
  return (contributorId) =>
    inTransaction(async () => {
      await prisma.treasuryRelation.updateMany({ where: { contributorId, ...(relationId && { id: { not: relationId } }) }, data: { contributorId: null } });
      if (relationId) await prisma.treasuryRelation.update({ where: { id: relationId }, data: { contributorId, ...moved } });
      // The contact's email and phones, written by its own service.
      if (contactId && Object.keys(contactChanges).length) await updateClientContact(contactId, contactChanges);
      // Its row emptied when its details went to the relation or the contact, and when it leaves one (nothing stale
      // comes back as its own).
      const emptied = details || current?.link === 'RELATION' || current?.link === 'CONTACT';
      await prisma.contributor.update({ where: { id: contributorId }, data: { teamMember: member, contactId, ...(emptied && EMPTY_PERSON_DETAILS) } });
      // Once saved: the comments of the occurrences it made disappear.
      await after();
    });
}

/** Kinds of the people archived and restored with what they are linked to. */
export const LINKED_PEOPLE_KINDS: ReadonlySet<ArchivableKind> = new Set(['CONTRIBUTOR', 'TREASURY_RELATION', 'CLIENT_CONTACT']);

/**
 * People archived and restored with some others, being linked to them: the relation and the contact of a
 * contributor, the contributor of a relation or of a contact. A member is its own contributor (nothing else); a
 * client is not a person (never along).
 * @param {ArchivableKind} kind Kind of the people given (`LINKED_PEOPLE_KINDS`; any other: none).
 * @param {readonly string[]} ids People.
 * @returns {Promise<ArchiveTargets>} People along, by kind.
 */
export async function linkedPeople(kind: ArchivableKind, ids: readonly string[]): Promise<ArchiveTargets> {
  const list = [...ids];
  /**
   * Id of a row.
   * @param {{ id: string }} row Row.
   * @returns {string} Id.
   */
  const idOf = (row: { id: string }) => row.id;
  if (kind === 'CONTRIBUTOR') {
    const [relations, contacts] = await Promise.all([
      prisma.treasuryRelation.findMany({ where: { contributorId: { in: list } }, select: { id: true } }),
      prisma.clientContact.findMany({ where: { contributor: { is: { id: { in: list } } } }, select: { id: true } }),
    ]);
    return { TREASURY_RELATION: relations.map(idOf), CLIENT_CONTACT: contacts.map(idOf) };
  }
  if (kind === 'TREASURY_RELATION') return { CONTRIBUTOR: (await prisma.contributor.findMany({ where: { treasuryRelations: { some: { id: { in: list } } } }, select: { id: true } })).map(idOf) };
  if (kind === 'CLIENT_CONTACT') return { CONTRIBUTOR: (await prisma.contributor.findMany({ where: { contactId: { in: list } }, select: { id: true } })).map(idOf) };
  return {};
}

/**
 * Refuses an archiving or a restoring of people that would break a rule, from the elements whose state changes (those
 * along included): « Moi » is never archived (BAD_USER_INPUT « Vous ne pouvez pas vous archiver. »); a contact of an
 * archived client is not restored, nor through its contributor (BAD_USER_INPUT « Restaurez d’abord le client. »).
 * @param {ArchiveTargets} changing Elements whose state changes, by kind.
 * @param {boolean} archived Archives (else restores).
 * @returns {Promise<void>}
 */
export async function assertPeopleArchivable(changing: ArchiveTargets, archived: boolean): Promise<void> {
  const contributorIds = [...(changing.CONTRIBUTOR ?? [])];
  const contactIds = [...(changing.CLIENT_CONTACT ?? [])];
  if (archived && contributorIds.length && (await prisma.contributor.count({ where: { id: { in: contributorIds }, userId: { not: null } } })))
    throw clientError('BAD_USER_INPUT', 'Vous ne pouvez pas vous archiver.');
  if (!archived && contactIds.length && (await prisma.clientContact.count({ where: { id: { in: contactIds }, client: { archivedAt: { not: null } } } })))
    throw clientError('BAD_USER_INPUT', 'Restaurez d’abord le client.');
}
