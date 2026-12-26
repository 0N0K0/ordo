import { chosenAvatar, itemOptions, itemRenderOption } from '../../../components/items/item-look';
import { LabeledField } from '../../../components/inputs/LabeledField';
import { AddItemButton } from '../../../components/actions/AddItemButton';
import { Group, Select, Text } from '@mantine/core';
import { listLinksFormSchema } from '@ordo/shared';

import { useAppForm } from '../../../hooks/use-app-form';
import { useFieldSave } from '../../../hooks/use-field-save';
import { useListLinks, useListMutations, useLists, type ListOwner } from '../api';
import { MultiplierInput } from './MultiplierInput';
import { RemoveButton } from '../../../components/actions/RemoveButton';
import { archivedIds } from '../../../lib/archive';
import { withoutDrafts } from '../../../lib/drafts';

/** A list of the owner as its panel edits it: the multiplier being typed may be empty. */
interface LinkValue {
  listId: string;
  multiplier: number | '';
}

/** Lists of the owner, as the panel edits them. */
interface LinksValues extends Record<string, unknown> {
  links: LinkValue[];
}

/**
 * Lists of a routine, an event or a task, each times a multiplier, saved as they change: each occurrence (or the
 * task) gets a checklist made of them. Shown once its lists are loaded.
 * @param {{ owner: ListOwner }} props Routine, event or task.
 * @returns {JSX.Element | null} Field.
 */
export function ListLinksField({ owner }: { owner: ListOwner }) {
  const { data: links } = useListLinks(owner);
  if (!links) return null;
  return <ListLinksForm owner={owner} links={links.map((link) => ({ listId: link.listId, multiplier: link.multiplier }))} />;
}

/**
 * Lists of an owner, saved field by field (`useFieldSave`): a list chosen, added or removed at once,
 * a multiplier on leaving it (and when the panel closes while it is typed); the lists of the cache
 * followed.
 * @param {{ owner: ListOwner, links: LinkValue[] }} props Owner and its lists, as the cache holds them now.
 * @returns {JSX.Element} Field.
 */
function ListLinksForm({ owner, links }: { owner: ListOwner; links: LinkValue[] }) {
  const { data: lists } = useLists();
  const { setLinks } = useListMutations();
  const base = useAppForm<LinksValues>({ initialValues: { links }, schema: listLinksFormSchema });
  const { form, commit } = useFieldSave(base, {
    // Its one field: the lists with their multipliers.
    save: ({ links: changed }) => (changed ? setLinks.mutateAsync({ owner, links: changed.map((link) => ({ listId: link.listId, multiplier: Number(link.multiplier) })) }) : Promise.resolve()),
    schema: listLinksFormSchema,
    saved: { links },
    onBlur: ['links'],
  });
  const current = form.values.links;
  /**
   * Changes the lists and saves them at once (a list chosen, added or removed).
   * @param {LinkValue[]} next Lists.
   * @returns {void}
   */
  const change = (next: LinkValue[]) => {
    form.setFieldValue('links', next);
    commit(['links']);
  };
  // The archived lists and the drafts are not offered (those linked already stay).
  const options = itemOptions(
    withoutDrafts(
      lists ?? [],
      current.map((link) => link.listId),
    ),
    undefined,
    current.map((link) => link.listId),
  );
  const archived = archivedIds(lists);
  /**
   * Portions a list is made for (its multiplier asked as portions).
   * @param {string} listId List.
   * @returns {number | null} Portions, none without.
   */
  const portionsOf = (listId: string) => lists?.find((list) => list.id === listId)?.portions ?? null;
  const free = options.filter((option) => !archived.has(option.value) && !current.some((link) => link.listId === option.value));
  return (
    <LabeledField label="Listes">
      <Text size="xs" c="dimmed">
        Chaque occurrence a sa liste à cocher, faite de ces listes à son ouverture (modifiable ensuite).
      </Text>
      {current.map((link, index) => (
        <Group key={link.listId} gap="xs" wrap="nowrap" align="flex-start">
          <Select
            size="xs"
            style={{ flex: 1 }}
            aria-label={`Liste ${index + 1}`}
            allowDeselect={false}
            data={options.filter((option) => option.value === link.listId || free.includes(option))}
            renderOption={itemRenderOption(options)}
            leftSection={chosenAvatar(lists ?? [], link.listId)}
            value={link.listId}
            onChange={(listId) => listId && change(current.map((other, position) => (position === index ? { ...other, listId } : other)))}
          />
          <MultiplierInput
            size="xs"
            w={portionsOf(link.listId) ? 130 : 90}
            portions={portionsOf(link.listId)}
            aria-label={`${portionsOf(link.listId) ? 'Portions' : 'Fois'}, liste ${index + 1}`}
            {...form.getInputProps(`links.${index}.multiplier`)}
          />
          <RemoveButton label="Retirer" aria-label={`Retirer la liste ${index + 1}`} onClick={() => change(current.filter((_, position) => position !== index))} />
        </Group>
      ))}
      <AddItemButton disabled={free.length === 0} onClick={() => change([...current, { listId: free[0].value, multiplier: 1 }])}>
        Ajouter une liste
      </AddItemButton>
    </LabeledField>
  );
}
