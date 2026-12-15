import { FloppyDiskIcon } from '@phosphor-icons/react';
import type { FieldGroup } from '../../hooks/use-field-save';
import { groupSaveState } from '../../lib/form';
import { ActionButton } from './ActionButton';

/**
 * « Enregistrer » of fields that only make sense together, in a panel saved field by field (`together` of
 * `useFieldSave`): right under them, on the right (a child of their Stack); nothing on a new item or read only.
 * @param {{ group: FieldGroup }} props Component props.
 * @returns {JSX.Element | null} Button.
 */
export function GroupSaveButton({ group }: { group: FieldGroup }) {
  if (!group.active) return null;
  return (
    <ActionButton icon={<FloppyDiskIcon aria-hidden />} style={{ alignSelf: 'flex-end' }} {...groupSaveState(group)} onClick={() => group.save()}>
      Enregistrer
    </ActionButton>
  );
}
