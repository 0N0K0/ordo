import type { ComponentProps } from 'react';
import { StateButton } from '../data-table/cells/StateButton';
import { useDraftRefusal } from '../../hooks/use-draft-refusal';
import { useSetDraft } from '../../hooks/use-set-draft';
import type { DraftableKind } from '../../lib/drafts';
import { draftRowsAction, draftStates } from './draft-entries';

interface DraftButtonProps {
  /** Kind of the element (`setDraft`). */
  kind: DraftableKind;
  /** The element: its id, its label, whether it is a draft. */
  item: { id: string; label: string; draft: boolean };
  /** Its type, for the message (« Tâche » → « Tâche « Bilan » mise en brouillon. »). */
  type: string;
  /** Named in the feminine (« Active », « Rendre active »). Optional. Default = false. */
  feminine?: boolean;
  /** Shown only (an archived element, or one read only by its parent). Optional. Default = false. */
  readOnly?: boolean;
  /** Size of the button (`StateButton`). Optional. Default = « sm ». */
  size?: ComponentProps<typeof StateButton>['size'];
}

/**
 * State button « Brouillon » / « Actif » of an element that may be a draft (a task, a routine, a forecast, a budget, a
 * recurring invoice, a shopping list, a list), in the header of its panel or page, the same for all: a gray pencil for
 * a draft, a blue check for an active one, named after its state, its tooltip « Rendre actif » / « Mettre en
 * brouillon »; one click changes it (`draftRowsAction`: told with « Annuler », a refusal of the API in an error toast).
 * A refusal the API foresees (`useDraftRefusal`: a task already an issue on GitHub, time spent, a parent that is a
 * draft, a shopping list bought…) disables it, its reason in its tooltip.
 * @param {DraftButtonProps} props Component props.
 * @returns {JSX.Element} Button.
 */
export function DraftButton({ kind, item, type, feminine = false, readOnly = false, size }: DraftButtonProps) {
  const mutation = useSetDraft(kind);
  const refusal = useDraftRefusal(kind, item.id, !readOnly);
  const action = draftRowsAction([item], mutation, { label: `${type} « ${item.label} »`, feminine });
  return (
    <StateButton
      {...draftStates(feminine)}
      value={item.draft}
      label={item.label}
      size={size}
      readOnly={readOnly || Boolean(refusal)}
      hint={readOnly ? undefined : (refusal ?? undefined)}
      loading={mutation.isPending}
      onChange={() => void action.onClick()}
    />
  );
}
