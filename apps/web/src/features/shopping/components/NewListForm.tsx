import { listSelectProps } from '../../../components/items/item-look';
import { countOf } from '../../../lib/text';
import { Checkbox, Stack, Text } from '@mantine/core';
import { useSheets } from '../../sheets/api';
import { shoppingListFormSchema } from '@ordo/shared';
import { useNavigate } from 'react-router';
import { z } from 'zod';
import { BatchMultiSelect } from '../../../components/inputs/BatchMultiSelect';
import { useAppForm } from '../../../hooks/use-app-form';
import { formCallbacks } from '../../../components/feedback/form-feedback';
import { useTaskContext } from '../../tasks/hooks/use-task-context';
import { useActiveWorkspace } from '../../workspaces/api';
import { useShoppingData, useShoppingMutations } from '../api';
import { sheetsAddedMessage, STOCK_LACK_NOTE, taskOptions } from '../lib/shopping-format';
import * as fmt from '../../../lib/format';
import { FormActions } from '../../../components/dialogs/FormActions';
import { unarchived } from '../../../lib/archive';
import { shoppingListPath } from '../../../app/pages';
import { LabelField } from '../../../components/inputs/LabelField';

const schema = shoppingListFormSchema.extend({ missing: z.boolean(), sheetIds: z.array(z.string()) });
type Values = z.input<typeof schema>;

interface NewListFormProps {
  /** Whether it takes the missing products, at first (when there are some). */
  missing: boolean;
  /** Sheets it is made of at first. */
  sheetIds: string[];
  /** Tasks it is attached to at first. */
  taskIds: string[];
  /**
   * Projects it is made for (a project and its sub-projects): a list belongs to a project through its tasks, so one of
   * their tasks is asked. Optional.
   */
  projectIds?: ReadonlySet<string>;
  onDone: () => void;
}

/**
 * New list: its name, the tasks it is attached to (one of a project at least, made from a project), whether it takes
 * the missing products (not archived), and the sheets it is made of (not archived), each once.
 * @param {NewListFormProps} props Component props.
 * @returns {JSX.Element} Form.
 */
export function NewListForm({ missing, sheetIds, taskIds, projectIds, onDone }: NewListFormProps) {
  const { data } = useShoppingData();
  const { data: sheets } = useSheets();
  // The archived products and sheets are left out.
  const missingCount = unarchived(data?.shoppingProducts ?? []).filter((product) => product.missing).length;
  const { perso } = useActiveWorkspace();
  const { context } = useTaskContext();
  const { createList } = useShoppingMutations();
  const navigate = useNavigate();
  const form = useAppForm<Values>({
    initialValues: { label: `${perso ? 'Achats' : 'Consommables'} du ${fmt.dayShort(new Date())}`, taskIds, missing, sheetIds },
    schema: projectIds ? schema.extend({ taskIds: z.array(z.string()).min(1, 'Choisissez une tâche du projet : la liste y apparaît par ses tâches.') }) : schema,
  });
  // From a project: its tasks only (and those already chosen).
  const options = taskOptions(context, taskIds).filter((option) => {
    if (!projectIds || taskIds.includes(option.value)) return true;
    const projectId = context?.taskById.get(option.value)?.projectId;
    return Boolean(projectId && projectIds.has(projectId));
  });

  const handleSubmit = form.onSubmit((values) =>
    createList.mutate(
      { label: values.label, taskIds: values.taskIds, missing: values.missing && missingCount > 0, sheetIds: values.sheetIds },
      formCallbacks(form, (created: { id: string; sheets: { added: number; covered: number } }) => sheetsAddedMessage('Liste d’achats créée', created.sheets), onDone, { then: (created) => navigate(shoppingListPath(created.id)) }),
    ),
  );

  return (
    <form onSubmit={handleSubmit} noValidate>
      <Stack gap="md">
        <LabelField data-autofocus {...form.getInputProps('label')} />
        <BatchMultiSelect
          label="Tâches"
          required={Boolean(projectIds)}
          placeholder={form.values.taskIds.length ? undefined : 'Aucune'}
          data={options}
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
          placeholder={form.values.sheetIds.length ? undefined : 'Aucune'}
          {...listSelectProps(sheets ?? [])}
          searchable
          clearable
          nothingFoundMessage="Aucune liste"
          {...form.getInputProps('sheetIds')}
        />
        <Text size="xs" c="dimmed">
          D’autres produits pourront être ajoutés ensuite.
        </Text>
        <FormActions onCancel={onDone} submitLabel="Créer" loading={createList.isPending} />
      </Stack>
    </form>
  );
}
