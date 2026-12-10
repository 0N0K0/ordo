import { agreed, sumOf } from '@ordo/shared';
import { deleteItemsAction, rowLabel } from '../../../components/data-table/selection/selection-actions';
import type { SelectionAction } from '../../../components/data-table/selection/SelectionBar';
import { countWith } from '../../../lib/text';

/** What the texts of a deletion say of a sheet. */
interface DeletedSheet {
  label: string;
  /** Its lines: items of its own, and sheets it contains (`childSheetId`). */
  items: readonly { childSheetId?: string | null }[];
  usedBy?: number | null;
  /** Lines of other sheets that contain it. */
  containedBy?: number | null;
}

/** What the deletion says of the sheets a sheet contains: only its lines go. */
const SHEETS_STAY = '(les fiches elles-mêmes restent)';

/**
 * Whether a line of a sheet is a sheet it contains.
 * @param {{ childSheetId?: string | null }} line Line.
 * @returns {boolean} A sheet.
 */
const isSheetLine = (line: { childSheetId?: string | null }): boolean => Boolean(line.childSheetId);

/**
 * « ses 3 éléments et 1 fiche contenue (les fiches elles-mêmes restent) »: the lines of a sheet deleted, its items of
 * its own and the sheets it contains counted apart.
 * @param {DeletedSheet['items']} lines Lines of the sheet (one at least).
 * @returns {string} Text.
 */
function linesText(lines: DeletedSheet['items']): string {
  const sheets = lines.filter(isSheetLine).length;
  const own = lines.length - sheets;
  const contained = `${sheets === 1 ? 'fiche contenue' : 'fiches contenues'} ${SHEETS_STAY}`;
  if (!sheets) return countWith(own, 'élément', ['son', 'ses']);
  if (!own) return sheets === 1 ? `sa ${contained}` : `ses ${sheets} ${contained}`;
  return `${countWith(own, 'élément', ['son', 'ses'])} et ${sheets} ${contained}`;
}

/**
 * « Supprimer » of sheets, the same texts on a row, a selection and the page of a sheet.
 * @param {readonly S[]} rows Sheets.
 * @param {(sheet: S) => Promise<unknown>} remove Deletes a sheet.
 * @param {() => void} [clear] Clears the selection once done. Optional.
 * @returns {SelectionAction} Action.
 */
export function deleteSheetsAction<S extends DeletedSheet>(rows: readonly S[], remove: (sheet: S) => Promise<unknown>, clear?: () => void): SelectionAction {
  return deleteItemsAction(rows, {
    noun: 'fiche',
    feminine: true,
    the: 'la fiche',
    label: rowLabel,
    risks: (subject, one, sheets) => {
      const usedBy = sumOf(sheets, (sheet) => sheet.usedBy ?? 0);
      const containedBy = sumOf(sheets, (sheet) => sheet.containedBy ?? 0);
      // « ses 0 éléments » left out: a sheet without items is deleted alone (« sera supprimée »).
      const alone = one && sheets[0].items.length === 0;
      const items = alone ? '' : one ? ` et ${linesText(sheets[0].items)}` : ` et leurs éléments${sheets.some((sheet) => sheet.items.some(isSheetLine)) ? ` et leurs fiches contenues ${SHEETS_STAY}` : ''}`;
      const users = usedBy === 1 ? 'de la routine, de l’évènement ou de la tâche qui' : `des ${usedBy} routines, évènements ou tâches qui`;
      const used = usedBy ? `, et ${agreed('retiré', alone, alone ? 1 : 2)} ${users} ${one ? 'l’' : 'les '}${usedBy === 1 ? 'a' : 'ont'}` : '';
      const holders = containedBy === 1 ? `de la fiche qui ${one ? 'la' : 'en'} contient` : `des ${containedBy} fiches qui ${one ? 'la' : 'en'} contiennent`;
      const contained = containedBy ? ` ${one ? 'Elle sera retirée' : 'Elles seront retirées'} ${holders}.` : '';
      return `${subject}${items} ${alone ? 'sera supprimée' : 'seront supprimés'} définitivement${used}.${contained} Les listes d’achats et les listes à cocher déjà faites ${one ? 'la' : 'les'} gardent.`;
    },
    remove,
    clear,
  });
}
