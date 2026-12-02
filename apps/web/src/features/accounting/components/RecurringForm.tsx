import { Fieldset, Input, Stack, Switch } from '@mantine/core';
import { DateField } from '../../../components/inputs/DateField';
import { DEFAULT_RECURRENCE, recurrenceSchema, recurringInvoiceSchema, ruleApart, storedRepetition, type Recurrence } from '@ordo/shared';
import { parisToday } from '../../../lib/dates';
import { formCallbacks, useAppForm, useFieldSave } from '../../../lib/form';
import { useRecurringInvoices, useRecurringMutations, type RecurringInvoice } from '../api/documents';
import { SaveStatus } from '../../../components/feedback/SaveStatus';
import { RuleRepetition } from '../../../components/recurrence/RuleRepetition';
import { openRecurringExceptions } from '../lib/open-recurring-exceptions';
import { FormActions } from '../../../components/dialogs/FormActions';
import { LabelField } from '../../../components/inputs/LabelField';

interface RecurringFormProps {
  /** Invoice made recurring (new schedule). */
  documentId?: string;
  /** Schedule edited. */
  recurring?: RecurringInvoice;
  onDone: () => void;
}

/** Values of the form: a repetition may be cleared, then asked for. */
const FORM_SCHEMA = recurringInvoiceSchema.extend({
  recurrence: recurrenceSchema.nullable().refine((rule) => rule !== null, 'Choisissez une répétition.'),
});

/** Values of the form of a schedule. */
type RecurringValues = {
  label: string;
  startDate: string;
  recurrence: Recurrence | null;
  autoFinalize: boolean;
  active: boolean;
};

/**
 * Values of the form of a schedule, as it is (a new one: today, monthly, active).
 * @param {RecurringInvoice} [recurring] Schedule, as the cache holds it. Optional.
 * @returns {RecurringValues} Values.
 */
const recurringValues = (recurring?: RecurringInvoice): RecurringValues => {
  // Read with its exceptions, kept apart (`storedRepetition`), split back when sent (`ruleApart`).
  const stored = recurring ? storedRepetition(recurring.recurrence, recurring.exceptions) : null;
  return {
    label: recurring?.label ?? '',
    startDate: recurring ? recurring.startDate : parisToday(),
    recurrence: stored ?? { ...DEFAULT_RECURRENCE, frequency: 'MONTHLY' },
    autoFinalize: recurring?.autoFinalize ?? false,
    active: recurring?.active ?? true,
  };
};

/**
 * Schedule of a recurring invoice: label, first issue date, repetition, drafts or final invoices, active. A new one is
 * a form with « Créer »; an existing one, its panel, saves each field as soon as it changes (the label on leaving it,
 * `useFieldSave`), the one of the cache followed; archived, it is read only.
 * @param {RecurringFormProps} props Component props.
 * @returns {JSX.Element} Form.
 */
export function RecurringForm({ documentId, recurring, onDone }: RecurringFormProps) {
  const { create, update } = useRecurringMutations();
  const { data: schedules } = useRecurringInvoices();
  const base = useAppForm<RecurringValues>({
    initialValues: recurringValues(recurring),
    schema: FORM_SCHEMA,
  });
  const current = recurring && (schedules?.find((item) => item.id === recurring.id) ?? recurring);
  const readOnly = Boolean(current?.archived);
  const { form, saving, commit } = useFieldSave(base, {
    // The fields changed only, its repetition with its exceptions (kept apart).
    save: recurring
      ? ({ recurrence, ...changes }) =>
          update.mutateAsync({
            id: recurring.id,
            input: { ...changes, ...(recurrence ? ruleApart(recurrence) : {}) },
          })
      : null,
    schema: FORM_SCHEMA,
    saved: current && recurringValues(current),
    // Its repetition once a choice is made or a number left (`onCommit`), its exceptions once applied.
    onBlur: ['label', 'recurrence'],
    readOnly,
  });
  const { values } = form;

  return (
    <form
      noValidate
      // A new schedule only: an existing one is saved field by field (Enter saves the label typed).
      onSubmit={form.onSubmit(({ recurrence, ...fields }) => {
        if (!recurrence || !documentId) return;
        create.mutate({ documentId, input: { ...fields, ...ruleApart(recurrence) } }, formCallbacks(form, 'Facture récurrente créée : la facture a été copiée comme modèle.', onDone));
      })}
    >
      <Fieldset variant="unstyled" disabled={readOnly} p={0} m={0}>
        <Stack gap="md">
          {recurring && !readOnly && <SaveStatus saving={saving} />}
          <LabelField data-autofocus={recurring ? undefined : true} placeholder="Maintenance mensuelle…" {...form.getInputProps('label')} />
          <DateField label="Première facture le" required {...form.getInputProps('startDate')} />
          <RuleRepetition
            weekly={false}
            allowNone={false}
            rule={values.recurrence}
            onChange={(recurrence) => form.setFieldValue('recurrence', recurrence)}
            onCommit={() => commit(['recurrence'])}
            start={values.startDate}
            openExceptions={(rule, onApply) => openRecurringExceptions({ rule, start: values.startDate, onApply })}
          />
          {form.errors.recurrence && <Input.Error>{form.errors.recurrence}</Input.Error>}
          <Switch
            label="Valider automatiquement"
            description="Les factures sont numérotées dès leur création ; sinon, elles sont créées en brouillon à vérifier."
            {...form.getInputProps('autoFinalize', { type: 'checkbox' })}
          />
          <Switch label="Active" {...form.getInputProps('active', { type: 'checkbox' })} />
          {!recurring && <FormActions onCancel={onDone} submitLabel="Créer" loading={create.isPending} />}
        </Stack>
      </Fieldset>
    </form>
  );
}
