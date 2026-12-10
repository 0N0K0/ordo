import { peopleOptions, type PeopleGroup, type PersonChoice } from '../../../components/people/people-options';
import { useActiveWorkspace } from '../../workspaces/api';

/**
 * The options builder of the people selects (peopleOptions), with the labels of the active workspace.
 * @returns {(contributors: PersonChoice[], relations: PersonChoice[]) => PeopleGroup[]} Builder.
 */
export function usePeopleOptions(): (contributors: PersonChoice[], relations: PersonChoice[]) => PeopleGroup[] {
  const { perso } = useActiveWorkspace();
  return (contributors, relations) => peopleOptions(contributors, relations, perso);
}
