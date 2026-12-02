import { personKey } from '../../../components/people/people-keys';

/**
 * Choices of the relations in a column filter of people (beneficiaries, assignees of an event): those without
 * contributor (one with a contributor is that contributor), by their people key « r:<id> », the archived flagged.
 * @param {readonly { id: string, name: string, archived: boolean, contributorId?: string | null }[]} relations Relations.
 * @returns {{ value: string, label: string, archived: boolean }[]} Choices.
 */
export const relationChoices = (relations: readonly { id: string; name: string; archived: boolean; contributorId?: string | null }[]) =>
  relations.filter((relation) => !relation.contributorId).map((relation) => ({ value: personKey('relation', relation.id), label: relation.name, archived: relation.archived }));

/**
 * Values of the « Assignés » filter for an event: its contributors as given (« Moi » added by the caller), then the
 * relations assigned to it by their people key, as the beneficiaries name them.
 * @param {readonly string[]} contributors Its contributors (with « Moi » when it is one of them).
 * @param {readonly string[]} relationIds Relations assigned to it.
 * @returns {string[]} Values.
 */
export const eventAssigneeKeys = (contributors: readonly string[], relationIds: readonly string[]): string[] => [...contributors, ...relationIds.map((id) => personKey('relation', id))];
