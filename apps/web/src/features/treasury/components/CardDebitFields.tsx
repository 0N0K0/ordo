import { Group, Select } from '@mantine/core';
import { MonthField } from '../../../components/inputs/MonthField';
import { itemSelectProps, type OptionItem } from '../../../components/items/item-look';
import { monthOfDay } from '../../../lib/dates';
import { cardChange, debitShift, shiftedDebitMonth, type CardOfEntry } from '../lib/cards';
import type { EntryValues } from '../lib/entry-values';

interface DebitShiftSelectProps {
  /** Months between the first day and the month of debit (0: the same month, 1: the next one; else none chosen). */
  shift: number;
  /** Label. Optional. Default = « Mois de prélèvement ». */
  label?: string;
  /** Message under it. Optional. */
  error?: string;
  /** Read only. Optional. Default = no. */
  readOnly?: boolean;
  /** Shift chosen (0 or 1). */
  onChange: (shift: number) => void;
}

/**
 * Month of debit of a repeated forecast on a card: « Prélevée le mois même » / « Prélevée le mois suivant » (each
 * occurrence the same).
 * @param {DebitShiftSelectProps} props Component props.
 * @returns {JSX.Element} Select.
 */
export function DebitShiftSelect({ shift, label = 'Mois de prélèvement', error, readOnly = false, onChange }: DebitShiftSelectProps) {
  return (
    <Select
      label={label}
      allowDeselect={false}
      data={[
        { value: '0', label: 'Prélevée le mois même' },
        { value: '1', label: 'Prélevée le mois suivant' },
      ]}
      value={shift === 0 || shift === 1 ? String(shift) : null}
      error={error}
      readOnly={readOnly}
      onChange={(value) => value && onChange(Number(value))}
    />
  );
}

interface CardDebitFieldsProps<T extends CardOfEntry & OptionItem> {
  /** Cards offered (those not archived, and the one of the movement). */
  cards: readonly T[];
  /** Card, month of debit and first day of the movement. */
  values: Pick<EntryValues, 'cardId' | 'debitMonth' | 'date'>;
  /** A repeated forecast: debited the same month as each occurrence or the next. Optional. Default = no. */
  repeated?: boolean;
  /** Messages under the card and the month. Optional. */
  errors?: { cardId?: unknown; debitMonth?: unknown };
  /** Read only. Optional. Default = no. */
  readOnly?: boolean;
  /** The card only, its month asked apart (repeated forecasts only: `DebitShiftSelect`). Optional. Default = no. */
  hideMonth?: boolean;
  /** Card chosen or cleared: its account, payment method and month of debit with it (`cardChange`), saved together. */
  onCard: (change: Partial<EntryValues>) => void;
  /** Month of debit chosen (YYYY-MM). */
  onDebitMonth: (month: string) => void;
}

/**
 * « Sur une carte » (a deferred debit card; none: « Non ») and, on a card, « Mois de prélèvement »: a month (never
 * before the month of the movement), or for a repeated forecast « Prélevée le mois même » / « Prélevée le mois
 * suivant » (`DebitShiftSelect`). Nothing without cards.
 * @param {CardDebitFieldsProps<T>} props Component props.
 * @returns {JSX.Element | null} Fields.
 */
export function CardDebitFields<T extends CardOfEntry & OptionItem>({ cards, values, repeated = false, errors = {}, readOnly = false, hideMonth = false, onCard, onDebitMonth }: CardDebitFieldsProps<T>) {
  if (!cards.length) return null;
  const shift = debitShift(values);
  return (
    <Group gap="sm" align="flex-start" grow>
      <Select
        label="Sur une carte"
        placeholder="Non"
        clearable
        {...itemSelectProps(cards, values.cardId)}
        value={values.cardId}
        error={errors.cardId as string | undefined}
        readOnly={readOnly}
        onChange={(cardId) => onCard(cardChange(cards.find((card) => card.id === cardId), values))}
      />
      {values.cardId &&
        !hideMonth &&
        (repeated ? (
          <DebitShiftSelect shift={shift} error={errors.debitMonth as string | undefined} readOnly={readOnly} onChange={(chosen) => values.date && onDebitMonth(shiftedDebitMonth(values.date, chosen))} />
        ) : (
          <MonthField
            label="Mois de prélèvement"
            required
            // Never before the month of the movement.
            minDate={values.date ? `${monthOfDay(values.date)}-01` : undefined}
            value={values.debitMonth ? `${values.debitMonth}-01` : null}
            error={errors.debitMonth as string | undefined}
            readOnly={readOnly}
            onChange={(value) => value && onDebitMonth(monthOfDay(value))}
          />
        ))}
    </Group>
  );
}
