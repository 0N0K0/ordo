import type { ListInput } from '@ordo/shared';
import type { QueryKey } from '@tanstack/react-query';
import { touchedKeys } from '../../../api/mutation';
import { listKey, allListsKey } from '../../../api/query-keys';

/**
 * Queries a change of some fields of a list reloads besides the list written from its answer (its page, the lists):
 * its project, the lists of lists (those of a project); its name, the lists of lists and the pages of lists (the
 * lines of the lists that contain it show its name); its note, portions and categories, nothing (the shopping lists
 * and the checklists keep the name they were made with).
 * @param {Partial<ListInput>} input Fields sent.
 * @returns {QueryKey[]} Keys.
 */
export function listTouchedKeys(input: Partial<ListInput>): QueryKey[] {
  return touchedKeys(input, { projectId: [allListsKey], label: [allListsKey, listKey] }, []);
}
