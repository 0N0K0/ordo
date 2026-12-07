import { LinkBreakIcon } from '@phosphor-icons/react';
import { confirmDestructive } from '../../../components/dialogs/confirm-destructive';
import { useMailActions } from '../api';

/**
 * « Détacher du projet » of a mail, confirmed: its copy kept in the project is deleted, with its files; the mail stays
 * in its box, if it is still there. The same from a mail read in its box and from a copy kept in Ordo.
 * @param {() => void} onDone What follows (the reader closed).
 * @returns {(copyId: string) => void} Asks, then unlinks.
 */
export function useConfirmUnlink(onDone: () => void): (copyId: string) => void {
  const { unlink } = useMailActions();
  return (copyId) =>
    confirmDestructive({
      title: 'Détacher le mail du projet',
      risks: 'La copie du mail conservée dans le projet sera supprimée, avec ses pièces jointes. Le mail reste dans la boîte mail, s’il y est encore.',
      confirmLabel: 'Détacher',
      confirmIcon: <LinkBreakIcon aria-hidden />,
      run: () => unlink.mutateAsync(copyId).then(() => onDone()),
      done: 'Mail détaché du projet.',
    });
}
