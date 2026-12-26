import { listSelectProps } from '../../../components/items/item-look';
import { countOf } from '../../../lib/text';
import { Checkbox, Stack, Text } from '@mantine/core';
import { useLists } from '../../lists/api';
import { shoppingListFormSchema } from '@ordo/shared';
import { useNavigate } from 'react-router';
import { z } from 'zod';
import { BatchMultiSelect } from '../../../components/inputs/BatchMultiSelect';
import { useAppForm } from '../../../hooks/use-app-form';
import { formCallbacks } from '../../../components/feedback/form-feedback';
import { useTaskContext } from '../../tasks/hooks/use-task-context';
import { ProjectSelect } from '../../tasks/components/task-ui';
import { useActiveWorkspace } from '../../workspaces/api';
import { useShoppingData, useShoppingMutations } from '../api';
import { listsAddedMessage, STOCK_LACK_NOTE, taskOptions } from '../lib/shopping-format';
import * as fmt from '../../../lib/format';
import { FormActions } from '../../../components/dialogs/FormActions';
import { unarchived } from '../../../lib/archive';
import { withoutDrafts } from '../../../lib/drafts';
import { shoppingListPath } from '../../../app/pages';
import { LabelField } from '../../../components/inputs/LabelField';

const schema = shoppingListFormSchema.omit({ routineOccurrences: true }).extend({ missing: z.boolean(), listIds: z.array(z.string()) });
type Values = z.input<typeof schema>;

interface NewShoppingListFormProps {
  /** Whether it takes the missing products, at first (when there are some). */
  missing: boolean;
  /** Lists it is made of at first. */
  listIds: string[];
  /** Tasks it is attached to at first. */
  taskIds: string[];
  /** Project it is put in at first (made from a project). Optional. Default = none. */
  projectId?: string | null;
  /** Created as a draft (« Nouveau brouillon »). Optional. Default = false. */
  draft?: boolean;
  onDone: () => void;
}

/**
 * New list: its name, its project (the project it is made from, at first), the tasks it is attached to, whether it
 * takes the missing products (not archived), and the lists it is made of (neither archived nor drafts), each once.
 * @param {NewShoppingListFormProps} props Component props.
 * @returns {JSX.Element} Form.
 */
export function NewShoppingListForm({ missing, listIds, taskIds, projectId = null, draft = false, onDone }: NewShoppingListFormProps) {
  const { data } = useShoppingData();
  const { data: lists } = useLists();
  // The archived products and lists are left out, as the lists that are drafts.
  const missingCount = unarchived(data?.shoppingProducts ?? []).filter((product) => product.missing).length;
  const { perso } = useActiveWorkspace();
  const { context } = useTaskContext();
  const { createShoppingList } = useShoppingMutations();
  const navigate = useNavigate();
  const form = useAppForm<Values>({
    initialValues: { label: `${perso ? 'Achats' : 'Consommables'} du ${fmt.dayShort(new Date())}`, taskIds, projectId, missing, listIds },
    schema,
  });

  const handleSubmit = form.onSubmit((values) =>
    createShoppingList.mutate(
      { label: values.label, taskIds: values.taskIds, projectId: values.projectId, missing: values.missing && missingCount > 0, listIds: values.listIds, draft },
      formCallbacks(form, (created: { shoppingList: { id: string }; lists: { added: number; covered: number } }) => listsAddedMessage('Liste d’achats créée', created.lists), onDone, { then: (created) => navigate(shoppingListPath(created.shoppingList.id)) }),
    ),
  );

  return (
    <form onSubmit={handleSubmit} noValidate>
      <Stack gap="md">
        <LabelField data-autofocus {...form.getInputProps('label')} />
        {context && <ProjectSelect context={context} label="Projet" placeholder="Aucun" clearable {...form.getInputProps('projectId')} />}
        <BatchMultiSelect
          label="Tâches"
          placeholder={form.values.taskIds.length ? undefined : 'Aucune'}
          data={taskOptions(context, taskIds)}
          searchable
          clearable
          nothingFoundMessage="Aucune tâche"
          disabled={!context}
          {...form.getInputProps('taskIds')}
        />
        <Checkbox
          label={`Reprendre les produits en manque (${countOf(missingCount, 'produit')})`}
          disabled={missingCount === 0}
          {...form.getInputProps('missing', { type: 'checkbox' })}
          checked={form.values.missing && missingCount > 0}
        />
        <BatchMultiSelect
          label="Listes"
          description={`Leurs éléments s’ajoutent une fois chacune, quantités additionnées par produit. ${STOCK_LACK_NOTE}`}
          placeholder={form.values.listIds.length ? undefined : 'Aucune'}
          {...listSelectProps(withoutDrafts(lists ?? []))}
          searchable
          clearable
          nothingFoundMessage="Aucune liste"
          {...form.getInputProps('listIds')}
        />
        <Text size="xs" c="dimmed">
          D’autres produits pourront être ajoutés ensuite.
        </Text>
        <FormActions onCancel={onDone} submitLabel="Créer" loading={createShoppingList.isPending} />
      </Stack>
    </form>
  );
}
