import { agreed, sumOf } from '@ordo/shared';
import { deleteItemsAction, rowLabel } from '../../../components/data-table/selection/selection-actions';
import type { SelectionAction } from '../../../components/data-table/selection/SelectionBar';
import { countWith } from '../../../lib/text';

/** What the texts of a deletion say of a list. */
interface DeletedList {
  label: string;
  /** Its lines: items of its own, and lists it contains (`childListId`). */
  items: readonly { childListId?: string | null }[];
  usedBy?: number | null;
  /** Lines of other lists that contain it. */
  containedBy?: number | null;
}

/** What the deletion says of the lists a list contains: only its lines go. */
const LISTS_STAY = '(les listes elles-mêmes restent)';

/**
 * Whether a line of a list is a list it contains.
 * @param {{ childListId?: string | null }} line Line.
 * @returns {boolean} A list.
 */
const isListLine = (line: { childListId?: string | null }): boolean => Boolean(line.childListId);

/**
 * « ses 3 éléments et 1 liste contenue (les listes elles-mêmes restent) »: the lines of a list deleted, its items of
 * its own and the lists it contains counted apart.
 * @param {DeletedList['items']} lines Lines of the list (one at least).
 * @returns {string} Text.
 */
function linesText(lines: DeletedList['items']): string {
  const lists = lines.filter(isListLine).length;
  const own = lines.length - lists;
  const contained = `${lists === 1 ? 'liste contenue' : 'listes contenues'} ${LISTS_STAY}`;
  if (!lists) return countWith(own, 'élément', ['son', 'ses']);
  if (!own) return lists === 1 ? `sa ${contained}` : `ses ${lists} ${contained}`;
  return `${countWith(own, 'élément', ['son', 'ses'])} et ${lists} ${contained}`;
}

/**
 * « Supprimer » of lists, the same texts on a row, a selection and the page of a list.
 * @param {readonly S[]} rows Lists.
 * @param {(list: S) => Promise<unknown>} remove Deletes a list.
 * @param {() => void} [clear] Clears the selection once done. Optional.
 * @returns {SelectionAction} Action.
 */
export function deleteListsAction<S extends DeletedList>(rows: readonly S[], remove: (list: S) => Promise<unknown>, clear?: () => void): SelectionAction {
  return deleteItemsAction(rows, {
    noun: 'liste',
    feminine: true,
    the: 'la liste',
    label: rowLabel,
    risks: (subject, one, lists) => {
      const usedBy = sumOf(lists, (list) => list.usedBy ?? 0);
      const containedBy = sumOf(lists, (list) => list.containedBy ?? 0);
      // « ses 0 éléments » left out: a list without items is deleted alone (« sera supprimée »).
      const alone = one && lists[0].items.length === 0;
      const items = alone ? '' : one ? ` et ${linesText(lists[0].items)}` : ` et leurs éléments${lists.some((list) => list.items.some(isListLine)) ? ` et leurs listes contenues ${LISTS_STAY}` : ''}`;
      const users = usedBy === 1 ? 'de la routine, de l’évènement ou de la tâche qui' : `des ${usedBy} routines, évènements ou tâches qui`;
      const used = usedBy ? `, et ${agreed('retiré', alone, alone ? 1 : 2)} ${users} ${one ? 'l’' : 'les '}${usedBy === 1 ? 'a' : 'ont'}` : '';
      const holders = containedBy === 1 ? `de la liste qui ${one ? 'la' : 'en'} contient` : `des ${containedBy} listes qui ${one ? 'la' : 'en'} contiennent`;
      const contained = containedBy ? ` ${one ? 'Elle sera retirée' : 'Elles seront retirées'} ${holders}.` : '';
      return `${subject}${items} ${alone ? 'sera supprimée' : 'seront supprimés'} définitivement${used}.${contained} Les listes d’achats et les listes à cocher déjà faites ${one ? 'la' : 'les'} gardent.`;
    },
    remove,
    clear,
  });
}
