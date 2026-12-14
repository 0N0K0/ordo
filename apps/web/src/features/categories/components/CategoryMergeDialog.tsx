import { Loader, Select, Stack } from '@mantine/core';
import { ArrowsMergeIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { DestructiveActions, DestructiveRisks } from '../../../components/dialogs/DestructiveActions';
import { notifySuccess, onMutationError } from '../../../components/feedback/notify';
import { categoryOptions, categoryPaths } from '../../../components/tree/category-tree';
import { treeSelectProps } from '../../../components/tree/tree-select';
import { unarchivedOffered } from '../../../lib/archive';
import { useCategories, useCategoryUses, type Category } from '../api';
import { mergeRisks } from '../lib/categories';

interface CategoryMergeDialogProps {
  /** Category merged (deleted). */
  category: Category;
  /** The merge, once confirmed (the mutation of the settings list, kept once the dialog is gone). */
  merge: (variables: { fromId: string; intoId: string }) => Promise<unknown>;
  /** Closes the dialog. */
  onClose: () => void;
}

/**
 * Confirmation of the merge of a category into another, chosen among every category of the workspace (any usage; not
 * itself nor one of its sub-categories, not an archived one): what passes to the kept one (counted when the dialog opens,
 * `useCategoryUses`), the merged one deleted, its sub-categories moved, the usages united; the confirmation (first, in
 * red) waits for the choice and the count; told in a toast.
 * @param {CategoryMergeDialogProps} props Component props.
 * @returns {JSX.Element} Dialog content.
 */
export function CategoryMergeDialog({ category, merge, onClose }: CategoryMergeDialogProps) {
  const { data: categories = [] } = useCategories();
  const { data: uses } = useCategoryUses(category.id);
  const [intoId, setIntoId] = useState<string | null>(null);
  const paths = categoryPaths(categories);
  const from = paths.get(category.id) ?? category.label;
  const into = intoId ? (paths.get(intoId) ?? '') : null;
  return (
    <Stack gap="md">
      <Select
        label="Fusionner avec"
        placeholder="Catégorie gardée"
        required
        searchable
        {...treeSelectProps(categoryOptions(categories, category.id, unarchivedOffered(categories)))}
        value={intoId}
        onChange={setIntoId}
        nothingFoundMessage="Aucune catégorie"
        comboboxProps={{ withinPortal: true }}
      />
      {into !== null && (
        <DestructiveRisks>{uses ? mergeRisks(uses, from, into, { underParent: Boolean(categories.find((other) => other.id === intoId)?.parentId) }) : <Loader size="xs" type="dots" aria-label="Décompte de ce qui l’utilise" />}</DestructiveRisks>
      )}
      <DestructiveActions
        confirmLabel="Fusionner"
        confirmIcon={<ArrowsMergeIcon aria-hidden />}
        disabled={!intoId || !uses}
        onCancel={onClose}
        onConfirm={() => {
          if (!intoId) return;
          onClose();
          merge({ fromId: category.id, intoId }).then(() => notifySuccess(`« ${from} » fusionnée avec « ${into} ».`), onMutationError);
        }}
      />
    </Stack>
  );
}
