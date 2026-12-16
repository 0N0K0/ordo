import { ArrowsLeftRightIcon } from '@phosphor-icons/react';
import type { RowAction } from '../../../components/actions/ActionsMenu';
import { confirmDestructive } from '../../../components/dialogs/confirm-destructive';
import { relationWords, teamWords } from '../../../components/people/people-options';
import { notifyWithUndo, onMutationError, toastCallbacks } from '../../../components/feedback/notify';
import { useTaskContext } from '../../tasks/hooks/use-task-context';
import { useActiveWorkspace } from '../../workspaces/api';
import { useTreasuryTeamMutations, type TreasuryRelation } from '../api';
import { relationMemberName, relationToMemberLosses } from '../lib/team-conversion';

/**
 * « Transformer en proche » (« en relation » in a pro workspace) of a member of the team or household, and
 * « Transformer en membre » of a relation: entries of their « … » menus, asked first with what moves and what is lost.
 * A member made a relation loses nothing (« Annuler » in its toast makes it a member again); a relation made a member
 * may lose its name (its contributor's is kept), its lines of loan, its description and its comments: the dialog lists
 * them and then says it is irreversible; its toast, which names the member by its contributor's name, never has
 * « Annuler » (the opposite would not give back what it was). The occurrences of routines lost are confirmed as for
 * any change of the people (none: the birthday stays the same).
 * @returns {{ member: Function, relation: Function }} Entries.
 */
export function useTeamConversion() {
  const { memberToRelation, relationToMember } = useTreasuryTeamMutations();
  const { perso } = useActiveWorkspace();
  const words = relationWords(perso);
  const team = teamWords(perso).of;
  const { context } = useTaskContext();
  const contributorName = new Map((context?.contributors ?? []).map((contributor) => [contributor.id, contributor.name]));
  return {
    /**
     * Entry making a member a relation; none for « Moi » (always a member) nor for an archived one (read only).
     * @param {{ id: string, name: string, isMe: boolean, archived: boolean }} member Member.
     * @returns {RowAction | null} Entry.
     */
    member: (member: { id: string; name: string; isMe: boolean; archived: boolean }): RowAction | null =>
      member.isMe || member.archived
        ? null
        : {
            label: `Transformer en ${words.noun.toLowerCase()}`,
            icon: <ArrowsLeftRightIcon aria-hidden />,
            onClick: () =>
              confirmDestructive({
                title: `Transformer en ${words.noun.toLowerCase()}`,
                reversible: true,
                confirmLabel: 'Transformer',
                confirmIcon: <ArrowsLeftRightIcon aria-hidden />,
                risks: `« ${member.name} » ne sera plus membre ${team} mais ${words.a} : ses lignes, ses budgets, ses coordonnées et son anniversaire passent ${words.to}. Cette personne reste le même contributeur (tâches, projets, agenda).`,
                onConfirm: () =>
                  memberToRelation.mutate(member.id, {
                    onSuccess: ({ id: relationId }) =>
                      notifyWithUndo(`${member.name} est maintenant ${words.a}.`, () => relationToMember.mutate(relationId, toastCallbacks(`${member.name} est de nouveau membre.`))),
                    onError: onMutationError,
                  }),
              }),
          },
    /**
     * Entry making a relation a member; none for an archived one (read only: restored first), nor while the
     * contributors are not loaded for one linked to a contributor (its name, perhaps lost, is not known yet).
     * @param {TreasuryRelation} relation Relation.
     * @returns {RowAction | null} Entry.
     */
    relation: (relation: TreasuryRelation): RowAction | null => {
      // The member is its contributor, under its own name: none shown until it is known.
      const name = relationMemberName(relation, contributorName);
      if (relation.archived || name === null) return null;
      const losses = relationToMemberLosses(relation, relation.contributorId ? name : null);
      return {
        label: 'Transformer en membre',
        icon: <ArrowsLeftRightIcon aria-hidden />,
        onClick: () =>
          confirmDestructive({
            title: 'Transformer en membre',
            reversible: losses.length === 0,
            confirmLabel: 'Transformer',
            confirmIcon: <ArrowsLeftRightIcon aria-hidden />,
            risks: [
              `« ${relation.name} » devient membre ${team} : ${relation.contributorId ? 'son contributeur' : 'un contributeur à son nom est créé, qui'} prend ses lignes, ses budgets, ses coordonnées et son anniversaire, et remplace ${words.the} dans les évènements, les bénéficiaires et les listes d’achats.`,
              ...losses,
            ].join(' '),
            run: () => relationToMember.mutateAsync(relation.id),
            done: `${name} est maintenant membre.`,
          }),
      };
    },
  };
}
