import { taggedKey } from '../core/tagged-key';

/** Kinds of people a field can hold: contributors, members of the team or household, relations (people out of it). */
export type PersonKind = 'contributor' | 'member' | 'relation';

/** Tag of each kind of people in a key mixing kinds (`personKey`): « c:<id> », « m:<id> », « r:<id> ». */
export const PERSON_KEY_TAGS: Readonly<Record<PersonKind, string>> = { contributor: 'c', member: 'm', relation: 'r' };

/**
 * Value of a person in a select or a filter mixing kinds: « c:<id> », « m:<id> », « r:<id> ».
 * @param {PersonKind} kind Kind.
 * @param {string} id Id.
 * @returns {string} Key.
 */
export const personKey = (kind: PersonKind, id: string): string => taggedKey(PERSON_KEY_TAGS[kind], id);

/**
 * How the columns of people of the tables name a member of the team or household in their values (and so in the
 * filters saved on them), by column: a member key (« m:<id> ») for whom a line or a budget is and the people of a
 * shopping row, a contributor key (« c:<id> ») for the beneficiaries, the bare id of the contributor for the assignees
 * (the relations of an event among them: « r:<id> »). The other columns hold no relation.
 */
export const PEOPLE_FILTER_FIELDS: Readonly<Record<string, PersonKind | 'id'>> = {
  whom: 'member',
  who: 'member',
  people: 'member',
  beneficiaries: 'contributor',
  assignees: 'id',
};

/**
 * Value of a relation become a member (« Transformer en membre ») in a filter on a column of people
 * (`PEOPLE_FILTER_FIELDS`): the key of its contributor in the form of that column; null for a column holding no member
 * (the value is then dropped).
 * @param {string | undefined} field Column filtered (none: a value outside a filter condition).
 * @param {string} contributorId Contributor of the relation.
 * @returns {string | null} Value given instead.
 */
export function memberFilterValue(field: string | undefined, contributorId: string): string | null {
  const form = field === undefined ? undefined : PEOPLE_FILTER_FIELDS[field];
  if (!form) return null;
  return form === 'id' ? contributorId : personKey(form, contributorId);
}
