import { Group, Text, type ComboboxItem, type ComboboxLikeRenderOptionInput } from '@mantine/core';
import type { ReactNode } from 'react';
import { unarchived } from '../../lib/archive';
import { ItemAvatar } from './ItemAvatar';

/**
 * Whether an option shows an avatar: it has a color or an image (the items of the settings lists, projects…).
 * @param {{ color?: string | null, iconUrl?: string | null }} option Option.
 * @returns {boolean} With an avatar.
 */
export const hasAvatar = (option: { color?: string | null; iconUrl?: string | null }) => Boolean(option.color || option.iconUrl);

/** Option of an item of a settings list: its label, with its color and image for its avatar. */
interface ItemOption extends ComboboxItem {
  color?: string | null;
  iconUrl?: string | null;
}

/**
 * Look of the options with an avatar (their image, or their initials on their color), the others by their label alone.
 * @param {readonly ItemOption[]} options Options.
 * @returns {(input: ComboboxLikeRenderOptionInput<ComboboxItem>) => ReactNode} Render of an option.
 */
export function itemRenderOption(options: readonly ItemOption[]): (input: ComboboxLikeRenderOptionInput<ComboboxItem>) => ReactNode {
  const byValue = new Map(options.map((option) => [option.value, option]));
  return ({ option }) => {
    const item = byValue.get(option.value);
    return (
      <Group gap="xs" wrap="nowrap">
        {item && hasAvatar(item) && <ItemAvatar name={item.label} iconUrl={item.iconUrl} color={item.color} />}
        <Text size="sm" truncate>
          {option.label}
        </Text>
      </Group>
    );
  };
}

/** Item of a flat settings list offered as an option. */
export interface OptionItem {
  id: string;
  label: string;
  color?: string | null;
  iconUrl?: string | null;
  /** Archived: not offered, unless kept. Optional. */
  archived?: boolean | null;
}

/** Current value(s) of a field, offered even when archived. */
type KeptValues = string | readonly (string | null | undefined)[] | null | undefined;

/**
 * Options of the items of a flat settings list (a select, a column filter), each with its color and image for its
 * avatar; the archived items left out, except the current value(s).
 * @param {readonly OptionItem[]} items Items, in their order.
 * @param {(item: T) => string} [label] Label of an item. Optional. Default = its label.
 * @param {KeptValues} [keep] Current value(s), offered even when archived. Optional.
 * @returns {ItemOption[]} Options.
 */
export function itemOptions<T extends OptionItem>(items: readonly T[], label: (item: T) => string = (item) => item.label, keep?: KeptValues): ItemOption[] {
  return unarchived(items, keep).map((item) => ({ value: item.id, label: label(item), color: item.color ?? 'gray', iconUrl: item.iconUrl }));
}

/**
 * Choices of a column filter on the items of a flat settings list: all of them (archived ones keep their labels in
 * groups and saved filters), the archived flagged so the filter offers them only while they are in it.
 * @param {readonly OptionItem[]} items Items, in their order.
 * @param {(item: T) => string} [label] Label of an item. Optional. Default = its label.
 * @returns {(ItemOption & { archived?: boolean })[]} Choices.
 */
export function itemChoices<T extends OptionItem>(items: readonly T[], label: (item: T) => string = (item) => item.label): (ItemOption & { archived?: boolean })[] {
  return items.map((item) => ({ value: item.id, label: label(item), color: item.color ?? 'gray', iconUrl: item.iconUrl, ...(item.archived && { archived: true }) }));
}

/**
 * Props of a Select or MultiSelect of the items of a flat settings list: each option with its avatar (its image, or
 * its initials on its color), as the chosen ones; the archived items left out, except the current value(s).
 * @param {readonly OptionItem[]} items Items, in their order.
 * @param {(item: T) => string} [label] Label of an item. Optional. Default = its label.
 * @param {KeptValues} [keep] Current value(s), offered even when archived. Optional.
 * @returns {{ data: ItemOption[], renderOption: (input: ComboboxLikeRenderOptionInput<ComboboxItem>) => ReactNode }} Props.
 */
export function listSelectProps<T extends OptionItem>(
  items: readonly T[],
  label: (item: T) => string = (item) => item.label,
  keep?: KeptValues,
): { data: ItemOption[]; renderOption: (input: ComboboxLikeRenderOptionInput<ComboboxItem>) => ReactNode } {
  const data = itemOptions(items, label, keep);
  return { data, renderOption: itemRenderOption(data) };
}

/**
 * Avatar of the item chosen in a select (its image, or its initials on its color), before its value.
 * @param {readonly OptionItem[]} items Items.
 * @param {string | null | undefined} value Chosen item. Optional.
 * @param {(item: T) => string} [label] Label of an item. Optional. Default = its label.
 * @returns {ReactNode} Avatar, or nothing without a choice.
 */
export function chosenAvatar<T extends OptionItem>(items: readonly T[], value: string | null | undefined, label: (item: T) => string = (item) => item.label): ReactNode {
  const current = value ? items.find((item) => item.id === value) : undefined;
  return current ? <ItemAvatar name={label(current)} iconUrl={current.iconUrl} color={current.color} /> : undefined;
}

/**
 * Props of a Select of one item of a flat settings list (`listSelectProps`), with the avatar of the chosen item before it.
 * @param {readonly OptionItem[]} items Items, in their order.
 * @param {string | null | undefined} value Chosen item (offered even when archived). Optional.
 * @param {(item: T) => string} [label] Label of an item. Optional. Default = its label.
 * @param {KeptValues} [keep] Value(s) offered even when archived (a form: the value it opened with). Optional. Default = `value`.
 * @returns {object} Props: `data`, `renderOption`, `leftSection`.
 */
export function itemSelectProps<T extends OptionItem>(items: readonly T[], value: string | null | undefined, label: (item: T) => string = (item) => item.label, keep: KeptValues = value) {
  return { ...listSelectProps(items, label, keep), leftSection: chosenAvatar(items, value, label) };
}
