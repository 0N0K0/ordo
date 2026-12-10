import { itemSelectProps } from '../../../components/items/item-look';
import { Group, Select, Stack, Text } from '@mantine/core';
import { newSheetMultiplierSchema } from '@ordo/shared';
import { LabeledField } from '../../../components/inputs/LabeledField';
import { useState } from 'react';
import { confirmDestructive } from '../../../components/dialogs/confirm-destructive';
import { useSheets, type Sheet } from '../api';
import { FormActions } from '../../../components/dialogs/FormActions';
import { MultiplierInput } from './MultiplierInput';
import { RemoveButton } from '../../../components/actions/RemoveButton';
import { unarchived } from '../../../lib/archive';
import { useAsyncAction } from '../../../hooks/use-async-action';

interface SheetPickerProps<T> {
  /** Adds a sheet, times a multiplier (resolves once done). */
  onAdd: (sheetId: string, multiplier: number) => Promise<T>;
  /** Toast once added, made from what adding gave. Optional. Default = « Fiche ajoutée. ». */
  added?: (result: T) => string;
  /** Sheets already in the list, that can be taken out (their share of the items). Optional. */
  present?: { sheetId: string; label: string }[];
  onRemove?: (sheetId: string) => Promise<unknown>;
  onDone: () => void;
  /** Sheets offered besides not being archived (a sheet put in a sheet: none that would close a loop). Optional. Default = all. */
  offered?: (sheet: Sheet) => boolean;
  /** What adding it does. Optional. Default = its items summed with those of a list. */
  description?: string;
  /** Said after what adding it does (what the stock changes to it). Optional. */
  note?: string;
  /** A sheet made for some portions asked for some (« pour 6 portions »); else its multiplier as is. Optional. Default = true. */
  withPortions?: boolean;
}

/** Toast once a sheet is added. */
const SHEET_ADDED = 'Fiche ajoutée.';

/** What adding a sheet to a list does, said above its fields. */
const LIST_DESCRIPTION = 'Ses éléments s’ajoutent à ceux de la liste : un même produit (ou un même libellé dans la même unité) n’y figure qu’une fois, quantités additionnées et fiches indiquées.';

/**
 * Sheet added to a list (shopping list or checklist), times a multiplier (or for some portions when it has some): its
 * items (those of the sheets it contains too) summed with those of the list of the same product (or same label and
 * unit); the sheets of the list taken out of it. The archived sheets are not offered; a sheet put in a sheet takes
 * the same form (its own text, the sheets that would close a loop left out, its multiplier as is).
 * @param {SheetPickerProps<T>} props Component props.
 * @returns {JSX.Element} Form.
 */
export function SheetPicker<T>({ onAdd, added = () => SHEET_ADDED, present = [], onRemove, onDone, offered = () => true, description = LIST_DESCRIPTION, note, withPortions = true }: SheetPickerProps<T>) {
  // An archived sheet does not fill lists.
  const { data: all } = useSheets();
  const sheets = all && unarchived(all).filter(offered);
  const [sheetId, setSheetId] = useState<string | null>(null);
  const sheet = sheets?.find((other) => other.id === sheetId);
  const [multiplier, setMultiplier] = useState<number>(1);
  const { run: add, loading: pending } = useAsyncAction(async () => (sheetId ? added(await onAdd(sheetId, multiplier)) : null), { success: (message) => message ?? SHEET_ADDED, onDone });
  return (
    <Stack gap="md">
      <Text size="sm" c="dimmed">
        {note ? `${description} ${note}` : description}
      </Text>
      <Group gap="sm" align="flex-end" wrap="nowrap">
        <Select
          label="Fiche"
          placeholder={sheets?.length ? 'Choisir une fiche' : 'Aucune fiche'}
          searchable
          {...itemSelectProps(sheets ?? [], sheetId)}
          value={sheetId}
          onChange={setSheetId}
          style={{ flex: 1 }}
          data-autofocus
        />
        <MultiplierInput label="Fois" w={withPortions && sheet?.portions ? 160 : 100} step={1} portions={withPortions ? sheet?.portions : null} value={multiplier} onChange={(value) => typeof value === 'number' && newSheetMultiplierSchema.safeParse(value).success && setMultiplier(value)} />
      </Group>
      {present.length > 0 && onRemove && (
        <LabeledField label="Fiches de la liste">
          {present.map((sheet) => (
            <Group key={sheet.sheetId} gap="xs" justify="space-between" wrap="nowrap">
              <Text size="sm">{sheet.label}</Text>
              <RemoveButton
                label="Retirer"
                aria-label={`Retirer « ${sheet.label} » de la liste`}
                onClick={() =>
                  confirmDestructive({
                    title: 'Retirer la fiche',
                    risks: `La part de « ${sheet.label} » sera retirée des quantités de la liste, et les éléments qu’elle seule apportait (pas encore achetés ou cochés) seront supprimés.`,
                    run: () => onRemove(sheet.sheetId),
                    done: 'Fiche retirée.',
                  })
                }
              />
            </Group>
          ))}
        </LabeledField>
      )}
      <FormActions onCancel={onDone} submitLabel="Ajouter" disabled={!sheetId} loading={pending} onSubmit={() => void add()} />
    </Stack>
  );
}
