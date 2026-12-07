import type { SheetInput } from '@ordo/shared';
import type { QueryKey } from '@tanstack/react-query';
import { touchedKeys } from '../../../api/mutation';
import { sheetListsKey } from '../../../api/query-keys';

/**
 * Queries a change of some fields of a sheet reloads besides the sheet written from its answer (its page, the lists):
 * its project, the lists of sheets (those of a project); its name, note and categories, nothing (the shopping lists
 * and the checklists keep the name they were made with).
 * @param {Partial<SheetInput>} input Fields sent.
 * @returns {QueryKey[]} Keys.
 */
export function sheetTouchedKeys(input: Partial<SheetInput>): QueryKey[] {
  return touchedKeys(input, { projectId: [sheetListsKey] }, []);
}
