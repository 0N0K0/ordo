import { BankIcon } from '@phosphor-icons/react';
import type { useInvalidatingMutation } from '../../../api/mutation';
import type { RowMenuEntry } from '../../../components/actions/ActionsMenu';
import { formCallbacks } from '../../../components/feedback/form-feedback';
import { toastCallbacks } from '../../../components/feedback/notify';
import { openFormPanel } from '../../../components/panels/panels';
import { EntryPicker } from '../../treasury/components/EntryPicker';

/** Words of a shopping list and of an order in the action that attaches them to an entry. */
const PAYER_WORDS = {
  shoppingList: { name: 'Liste d’achats', items: 'éléments achetés de la liste qui ne sont dans aucune commande (ceux d’une commande comptent pour elle)' },
  order: { name: 'Commande', items: 'éléments de la commande' },
} as const;

interface EntryActionOptions {
  /** A shopping list (its items in no order) or an order. */
  kind: keyof typeof PAYER_WORDS;
  /** The list or the order: its id and the entry paying it. */
  payer: { id: string; entryId: string | null };
  /** Mutation attaching it to an entry (null: detaching it). */
  attach: ReturnType<typeof useInvalidatingMutation<{ id: string; entryId: string | null }, { id: string }>>;
  /** Why it is not paid now (a shopping list that is a draft): « Rattacher » disabled, the reason as its hint. Optional. Default = none. */
  refusal?: string;
}

/**
 * Entry of the menu of a list or an order, the same for both: « Rattacher à un mouvement » (the `EntryPicker` of the
 * treasury in its panel: the split by person added to the entry chosen), or « Détacher du mouvement » once attached
 * (its split stays). The forecasts that are drafts are not offered (a draft pays nothing); « Rattacher » is disabled
 * with its reason when the list cannot be paid (`refusal`).
 * @param {EntryActionOptions} options List or order, its mutation, why it is not paid now.
 * @returns {RowMenuEntry} Entry of the menu.
 */
export function entryAction({ kind, payer, attach, refusal }: EntryActionOptions): RowMenuEntry {
  const words = PAYER_WORDS[kind];
  if (payer.entryId) {
    return {
      label: 'Détacher du mouvement',
      icon: <BankIcon aria-hidden />,
      onClick: () => attach.mutate({ id: payer.id, entryId: null }, toastCallbacks(`${words.name} détachée du mouvement (sa répartition reste).`)),
    };
  }
  return {
    label: 'Rattacher à un mouvement',
    icon: <BankIcon aria-hidden />,
    disabled: Boolean(refusal),
    hint: refusal,
    onClick: () =>
      openFormPanel('Rattacher à un mouvement de trésorerie', (close) => (
        <EntryPicker
          intro={`Chaque personne concernée par des ${words.items} reçoit une ligne de répartition sur le mouvement : la somme de ses éléments (partagés à parts égales entre leurs personnes). Ce qui ne concerne personne reste non réparti ; un mouvement pas encore réparti qui a des catégories, un contexte ou un projet les garde sur une ligne à son libellé, pour ce que ces lignes laissent.`}
          onPick={(entry) => attach.mutate({ id: payer.id, entryId: entry.id }, formCallbacks(null, `${words.name} rattachée : la répartition a été ajoutée au mouvement.`, close))}
          onCancel={close}
          noDrafts
        />
      )),
  };
}
