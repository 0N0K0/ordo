import { Group, Select } from '@mantine/core';
import { PlusIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { ActionButton } from '../../../components/actions/ActionButton';
import { FormSkeleton } from '../../../components/feedback/Skeletons';
import * as fmt from '../../../lib/format';
import { sameName } from '../../../lib/text';
import { useShoppingLists } from '../../shopping/api';
import { openNewShoppingList } from '../../shopping/components/open-new-shopping-list';
import { shoppingListClosed, listsAddedMessage, STOCK_LACK_NOTE } from '../../shopping/lib/shopping-format';
import { useTaskContext } from '../../tasks/hooks/use-task-context';
import { unarchived } from '../../../lib/archive';
import { useListMutations, type List } from '../api';
import { ListPicker } from './ListPicker';

/**
 * « Ajouter à une liste d’achats » from the page of a list: the list given, its multiplier (or its portions) chosen,
 * added to an open shopping list chosen (neither closed nor archived) as from the shopping list (`ListPicker`, the
 * same toast), or « Nouvelle liste d’achats » made of it (`openNewShoppingList`, this panel closed: the new list takes it once,
 * its multiplier not carried, as every list chosen when a shopping list is made). A skeleton while the shopping lists
 * load; two of the same name told apart by the day they were made.
 * @param {{ list: Pick<List, 'id' | 'portions'>, onDone: () => void }} props List (its id and portions), closing of the panel.
 * @returns {JSX.Element} Form.
 */
export function ListToShoppingList({ list, onDone }: { list: Pick<List, 'id' | 'portions'>; onDone: () => void }) {
  const { context } = useTaskContext();
  const { data: shoppingLists, isPending } = useShoppingLists();
  const { addToShoppingList } = useListMutations();
  const [shoppingListId, setShoppingListId] = useState<string | null>(null);
  const open = unarchived(shoppingLists ?? []).filter((shoppingList) => !shoppingListClosed(shoppingList, context));
  if (isPending) return <FormSkeleton fields={2} />;
  // Two shopping lists of the same name told apart by the day they were made.
  const options = open.map((shoppingList) => ({
    value: shoppingList.id,
    label: open.some((other) => other.id !== shoppingList.id && sameName(other.label, shoppingList.label)) ? `${shoppingList.label} · ${fmt.day(shoppingList.createdAt)}` : shoppingList.label,
  }));
  return (
    <ListPicker
      list={list}
      ready={Boolean(shoppingListId)}
      note={STOCK_LACK_NOTE}
      before={
        <Group gap="sm" align="flex-end" wrap="nowrap">
          <Select
            label="Liste d’achats"
            placeholder={open.length ? 'Choisir une liste d’achats' : 'Aucune liste d’achats ouverte'}
            data={options}
            searchable
            value={shoppingListId}
            onChange={setShoppingListId}
            style={{ flex: 1 }}
            data-autofocus
          />
          <ActionButton
            priority="tertiary"
            icon={<PlusIcon aria-hidden />}
            onClick={() => {
              onDone();
              openNewShoppingList({ listIds: [list.id] });
            }}
          >
            Nouvelle liste d’achats
          </ActionButton>
        </Group>
      }
      onAdd={(listId, multiplier) => addToShoppingList.mutateAsync({ target: { shoppingListId: shoppingListId ?? '' }, listId, multiplier })}
      added={(result) => listsAddedMessage('Liste ajoutée', result)}
      onDone={onDone}
    />
  );
}
