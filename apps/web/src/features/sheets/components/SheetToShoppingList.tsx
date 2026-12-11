import { Group, Select } from '@mantine/core';
import { PlusIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { ActionButton } from '../../../components/actions/ActionButton';
import { FormSkeleton } from '../../../components/feedback/Skeletons';
import * as fmt from '../../../lib/format';
import { sameName } from '../../../lib/text';
import { useShoppingLists } from '../../shopping/api';
import { openNewList } from '../../shopping/components/open-new-list';
import { listClosed, sheetsAddedMessage, STOCK_LACK_NOTE } from '../../shopping/lib/shopping-format';
import { useTaskContext } from '../../tasks/hooks/use-task-context';
import { unarchived } from '../../../lib/archive';
import { useSheetMutations, type Sheet } from '../api';
import { SheetPicker } from './SheetPicker';

/**
 * « Ajouter à une liste d’achats » from the page of a list: the list given, its multiplier (or its portions) chosen,
 * added to an open shopping list chosen (neither closed nor archived) as from the shopping list (`SheetPicker`, the
 * same toast), or « Nouvelle liste d’achats » made of it (`openNewList`, this panel closed: the new list takes it once,
 * its multiplier not carried, as every list chosen when a shopping list is made). A skeleton while the shopping lists
 * load; two of the same name told apart by the day they were made.
 * @param {{ sheet: Pick<Sheet, 'id' | 'portions'>, onDone: () => void }} props List (its id and portions), closing of the panel.
 * @returns {JSX.Element} Form.
 */
export function SheetToShoppingList({ sheet, onDone }: { sheet: Pick<Sheet, 'id' | 'portions'>; onDone: () => void }) {
  const { context } = useTaskContext();
  const { data: lists, isPending } = useShoppingLists();
  const { addToShoppingList } = useSheetMutations();
  const [listId, setListId] = useState<string | null>(null);
  const open = unarchived(lists ?? []).filter((list) => !listClosed(list, context));
  if (isPending) return <FormSkeleton fields={2} />;
  // Two lists of the same name told apart by the day they were made.
  const options = open.map((list) => ({
    value: list.id,
    label: open.some((other) => other.id !== list.id && sameName(other.label, list.label)) ? `${list.label} · ${fmt.day(list.createdAt)}` : list.label,
  }));
  return (
    <SheetPicker
      sheet={sheet}
      ready={Boolean(listId)}
      note={STOCK_LACK_NOTE}
      before={
        <Group gap="sm" align="flex-end" wrap="nowrap">
          <Select
            label="Liste d’achats"
            placeholder={open.length ? 'Choisir une liste d’achats' : 'Aucune liste d’achats ouverte'}
            data={options}
            searchable
            value={listId}
            onChange={setListId}
            style={{ flex: 1 }}
            data-autofocus
          />
          <ActionButton
            priority="tertiary"
            icon={<PlusIcon aria-hidden />}
            onClick={() => {
              onDone();
              openNewList({ sheetIds: [sheet.id] });
            }}
          >
            Nouvelle liste d’achats
          </ActionButton>
        </Group>
      }
      onAdd={(sheetId, multiplier) => addToShoppingList.mutateAsync({ target: { listId: listId ?? '' }, sheetId, multiplier })}
      added={(result) => sheetsAddedMessage('Liste ajoutée', result)}
      onDone={onDone}
    />
  );
}
