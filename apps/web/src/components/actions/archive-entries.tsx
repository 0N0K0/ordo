import { ArchiveIcon, ArrowCounterClockwiseIcon } from '@phosphor-icons/react';
import { archivedMessage, type ArchiveMutation } from '../../lib/archive';
import { draftArchiveHint } from '../../lib/drafts';
import { notifyFailure, notifyWithUndo, onMutationError } from '../feedback/notify';

/**
 * Archives or restores elements, then tells it with an « Annuler » undo (putting them back); a failure in an error toast.
 * @param {ArchiveMutation} mutation Mutation (`useSetArchived(kind)`).
 * @param {object} options Options.
 * @param {readonly string[]} options.ids Elements.
 * @param {boolean} options.archived Archives (else restores).
 * @param {string} options.label What is changed, for the message (« « Courses » », « 3 listes »).
 * @param {boolean} [options.feminine] Named in the feminine (« archivée »). Optional. Default = false.
 * @param {string} [options.cascade] What is archived along (« avec ses projets »). Optional.
 * @returns {Promise<void>}
 */
export async function archiveWithUndo(
  mutation: ArchiveMutation,
  { ids, archived, label, feminine = false, cascade }: { ids: readonly string[]; archived: boolean; label: string; feminine?: boolean; cascade?: string },
): Promise<void> {
  try {
    await mutation.mutateAsync({ ids, archived });
  } catch (error) {
    notifyFailure(error);
    return;
  }
  notifyWithUndo(archivedMessage(label, archived, { feminine, count: ids.length, cascade }), () => void mutation.mutateAsync({ ids, archived: !archived }).catch(onMutationError));
}

/**
 * « Archiver » / « Restaurer » entry of the menu of an element (hidden from the lists, read only), told with its undo;
 * disabled on a draft (never archived), « Rendez-le actif pour l’archiver. » in its tooltip.
 * @param {{ archived?: boolean | null, draft?: boolean | null, type: string, label: string, feminine?: boolean, cascade?: string }} element Element: archived, a draft (optional), its type and its label, told « <Type> « libellé » » in the message (« Liste « Courses » archivée. »), its type in the feminine (optional), what is archived along (optional).
 * @param {ArchiveMutation} mutation Archive mutation of its kind (`useSetArchived(kind)`).
 * @param {string} id Element.
 * @param {() => void} [onDone] Called once archived or restored (closes its form…). Optional.
 * @returns {{ label: string, icon: JSX.Element, onClick: () => void, inMenu: true, disabled?: boolean, hint?: string }} Menu entry, never a button.
 */
export function archiveEntry(
  { archived, draft, type, label, feminine, cascade }: { archived?: boolean | null; draft?: boolean | null; type: string; label: string; feminine?: boolean; cascade?: string },
  mutation: ArchiveMutation,
  id: string,
  onDone?: () => void,
) {
  return {
    // eslint-disable-next-line no-restricted-syntax -- archiveEntry itself.
    label: archived ? 'Restaurer' : 'Archiver',
    icon: archived ? <ArrowCounterClockwiseIcon aria-hidden /> : <ArchiveIcon aria-hidden />,
    onClick: () => void archiveWithUndo(mutation, { ids: [id], archived: !archived, label: `${type} « ${label} »`, feminine, cascade }).then(onDone),
    inMenu: true as const,
    ...(draft && !archived ? { disabled: true, hint: draftArchiveHint(feminine) } : {}),
  };
}
