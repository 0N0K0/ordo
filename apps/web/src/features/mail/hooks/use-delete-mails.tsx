import { sumOf } from '@ordo/shared';
import { useRef, useState } from 'react';
import { confirmDestructive } from '../../../components/dialogs/confirm-destructive';
import { notifySuccess, notifyWarning, notifyWithUndo, onMutationError } from '../../../components/feedback/notify';
import { countOf, plural } from '../../../lib/text';
import { mailsForGoodRisks, restoredMailsMessage, trashedMailsMessage } from '../lib/mail-format';
import { fetchMailDeletion, useMailActions, type TrashedMails } from '../api';
import type { MailGroup } from '../lib/mail-groups';

/** Mails of a folder deleted, and what was moved to the trash. */
interface DeletedGroup {
  group: MailGroup;
  trashed: TrashedMails;
}

/**
 * Mails of a deletion « Annuler » can put back: found by their UIDs in the trash, else by their Message-IDs.
 * @param {TrashedMails} trashed Mails moved to the trash.
 * @returns {number} Mails.
 */
const restorable = (trashed: TrashedMails): number => (trashed.count ? Math.min(trashed.count, Math.max(trashed.uids.length, trashed.messageIds.length)) : 0);

/**
 * Errors of the requests that failed, each in an error toast.
 * @param {PromiseSettledResult<unknown>[]} results Results.
 * @returns {void}
 */
const reportFailures = (results: PromiseSettledResult<unknown>[]) => {
  for (const result of results) if (result.status === 'rejected') onMutationError(result.reason as Error);
};

/**
 * « Supprimer » of mails (one read, or those ticked, possibly from several folders and accounts). Moved to the trash:
 * done at once, with a toast « Annuler » that puts them back in their folder (none when none can be). Deleted for good
 * (already in the trash, or an account without trash): confirmed first, with the comments lost with them; the others
 * of a mixed selection go to the trash with their « Annuler ». A folder that fails is told in an error toast, the
 * others done.
 * @param {() => void} onGone What follows once mails left their folder (the selection emptied, the reader closed).
 * @returns {{ deleteMails: (groups: MailGroup[]) => void, busy: boolean }} Deletes the mails; busy while a check or a deletion of any of its folders runs.
 */
export function useDeleteMails(onGone: () => void): { deleteMails: (groups: MailGroup[]) => void; busy: boolean } {
  const { remove, restore } = useMailActions();
  // Checks and deletions in flight (a ref: two quick clicks see the first one), and their state shown.
  const inFlight = useRef(0);
  const [busy, setBusy] = useState(false);

  /**
   * Counts a request in flight while it runs: the button spins, and ignores clicks, until none is left.
   * @param {Promise<T>} request Request.
   * @returns {Promise<T>} The same request.
   */
  const track = <T,>(request: Promise<T>): Promise<T> => {
    inFlight.current += 1;
    setBusy(true);
    return request.finally(() => {
      inFlight.current -= 1;
      setBusy(inFlight.current > 0);
    });
  };

  /**
   * Puts mails back from the trash, and tells how many.
   * @param {DeletedGroup[]} deleted Mails moved to the trash.
   * @returns {void}
   */
  const putBack = (deleted: DeletedGroup[]) => {
    void Promise.allSettled(
      deleted.map(({ group, trashed }) => restore.mutateAsync({ accountId: group.accountId, folder: group.folder, uids: trashed.uids, uidValidity: trashed.uidValidity, messageIds: trashed.messageIds })),
    ).then((results) => {
      reportFailures(results);
      const asked = sumOf(results, (result, index) => (result.status === 'fulfilled' ? restorable(deleted[index]!.trashed) : 0));
      if (!asked) return;
      const { complete, message } = restoredMailsMessage(sumOf(results, (result) => (result.status === 'fulfilled' ? result.value : 0)), asked);
      if (complete) notifySuccess(message);
      else notifyWarning('Remise incomplète', message);
    });
  };

  /**
   * Deletes the mails, then tells what was deleted for good and offers to put back what went to the trash.
   * @param {MailGroup[]} targets Mails.
   * @returns {Promise<void>}
   */
  const run = async (targets: MailGroup[]) => {
    const results = await Promise.allSettled(targets.map((group) => track(remove.mutateAsync(group))));
    reportFailures(results);
    const deleted = results.flatMap((result, index) => (result.status === 'fulfilled' ? [{ group: targets[index]!, trashed: result.value }] : []));
    if (!deleted.length) return;
    onGone();
    const forGood = sumOf(deleted, ({ group, trashed }) => group.uids.length - trashed.count);
    if (forGood) notifySuccess(forGood === 1 ? 'Mail supprimé.' : `${countOf(forGood, 'mail')} supprimés.`);
    const trashed = deleted.filter((item) => item.trashed.count);
    if (!trashed.length) return;
    const canPutBack = trashed.filter((item) => restorable(item.trashed));
    const message = trashedMailsMessage(
      sumOf(trashed, (item) => item.trashed.count),
      sumOf(canPutBack, (item) => restorable(item.trashed)),
    );
    if (canPutBack.length) notifyWithUndo(message, () => putBack(canPutBack));
    else notifySuccess(message);
  };

  /**
   * Checks what the deletion would do, then deletes (at once to the trash, or once confirmed for good).
   * @param {MailGroup[]} groups Mails.
   * @returns {void}
   */
  const deleteMails = (groups: MailGroup[]) => {
    if (inFlight.current > 0) return;
    const targets = groups.map((group) => ({ ...group, uids: [...group.uids] }));
    const count = sumOf(targets, (group) => group.uids.length);
    void track(Promise.all(targets.map(fetchMailDeletion)))
      .then((deletions) => {
        const forGood = sumOf(targets, (group, index) => (deletions[index]!.forGood ? group.uids.length : 0));
        if (!forGood) return run(targets);
        confirmDestructive({
          title: plural(count, 'Supprimer le mail', 'Supprimer les mails'),
          risks: mailsForGoodRisks(count, forGood, sumOf(deletions, (deletion) => deletion.lostComments)),
          run: () => run(targets),
        });
      })
      .catch(onMutationError);
  };

  return { deleteMails, busy };
}
