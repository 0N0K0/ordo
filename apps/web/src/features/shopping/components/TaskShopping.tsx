import { SubSection } from '../../../components/page/SubSection';
import { ActionButton } from '../../../components/actions/ActionButton';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { Select } from '@mantine/core';
import { PlusIcon } from '@phosphor-icons/react';
import { toastCallbacks } from '../../../components/feedback/notify';
import type { Task } from '../../tasks/api';
import { useShoppingLists, useShoppingMutations } from '../api';
import { ShoppingListLinks } from './ShoppingListLinks';
import { openNewShoppingList } from './open-new-shopping-list';

import { unarchived } from '../../../lib/archive';
import { taskShoppingLists } from '../lib/shopping-format';

/**
 * Shopping lists of a task: their progress and total, a new list (from the missing products, or lists),
 * or an open list attached to it too (a list can be for several tasks).
 * @param {{ task: Task }} props Component props.
 * @returns {JSX.Element} Section.
 */
export function TaskShopping({ task }: { task: Task }) {
  const { data: lists } = useShoppingLists();
  const { updateShoppingList } = useShoppingMutations();
  // The archived lists are hidden.
  const own = taskShoppingLists(lists ?? [], task.id);
  const free = unarchived(lists ?? []).filter((list) => !list.taskIds.includes(task.id) && !list.closed);

  return (
    <SubSection
      title="Achats"
      gap="xs"
      action={
        !task.archived && (
          <ActionButton priority="secondary" size="compact-xs" icon={<PlusIcon aria-hidden />} onClick={() => openNewShoppingList({ taskIds: [task.id] })}>
            Nouvelle liste d’achats
          </ActionButton>
        )
      }
    >
      {own.length === 0 ? (
        <EmptyState compact message="Aucune liste d’achats." />
      ) : (
        <ShoppingListLinks shoppingLists={own} />
      )}
      {!task.archived && free.length > 0 && (
        <Select
          size="xs"
          placeholder="Rattacher une liste d’achats existante"
          searchable
          data={free.map((list) => ({ value: list.id, label: list.label }))}
          value={null}
          onChange={(id) => {
            const list = free.find((item) => item.id === id);
            if (list) updateShoppingList.mutate({ id: list.id, taskIds: [...list.taskIds, task.id] }, toastCallbacks('Liste d’achats rattachée à la tâche.'));
          }}
          aria-label="Rattacher une liste d’achats existante"
        />
      )}
    </SubSection>
  );
}
