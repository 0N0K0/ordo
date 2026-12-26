import { Input, Switch } from '@mantine/core';
import { DateField } from '../../../components/inputs/DateField';
import { DEFAULT_RECURRENCE, recurrenceSchema, RECURRING_INVOICE_FREQUENCIES, recurringInvoiceSchema, ruleApart, storedRepetition, type Recurrence } from '@ordo/shared';
import { parisToday } from '../../../lib/dates';
import { formCallbacks } from '../../../components/feedback/form-feedback';
import { useAppForm } from '../../../hooks/use-app-form';
import { useFieldSave } from '../../../hooks/use-field-save';
import { useRecurringInvoices, useRecurringMutations, type RecurringInvoice } from '../api/documents';
import { RuleRepetition } from '../../../components/recurrence/RuleRepetition';
import { openRecurringExceptions } from './open-recurring-exceptions';
import { FormActions } from '../../../components/dialogs/FormActions';
import { DetailLayout, PanelGroup } from '../../../components/panels/DetailLayout';
import { DraftButton } from '../../../components/actions/DraftButton';
import { PANEL_GROUPS } from '../../../components/panels/panel-groups';

interface RecurringFormProps {
  /** Invoice made recurring (new schedule). */
  documentId?: string;
  /** Schedule edited. */
  recurring?: RecurringInvoice;
  /** A new schedule created as a draft (« Rendre récurrente en brouillon »). Optional. Default = false. */
  draft?: boolean;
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
    active: recurring?.active ?? true,
  };
};

/**
 * Schedule of a recurring invoice: label, first issue date, repetition, paused or not (« En pause »). A new one is
 * a form with « Créer »; an existing one, its panel, saves each field as soon as it changes (the label on leaving it,
 * `useFieldSave`), the one of the cache followed; archived, it is read only. Laid out by `DetailLayout`: its label in
 * the header; its repetition in the main column; the group « Planification » (first issue date, « En pause ») on the side.
 * @param {RecurringFormProps} props Component props.
 * @returns {JSX.Element} Form.
 */
export function RecurringForm({ documentId, recurring, draft = false, onDone }: RecurringFormProps) {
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
  // Its pause: the field `active` the other way round.
  const pause = form.getInputProps('active', { type: 'checkbox' });

  return (
    <form
      noValidate
      // A new schedule only: an existing one is saved field by field (Enter saves the label typed).
      onSubmit={form.onSubmit(({ recurrence, ...fields }) => {
        if (!recurrence || !documentId) return;
        create.mutate({ documentId, input: { ...fields, ...ruleApart(recurrence) }, draft }, formCallbacks(form, 'Facture récurrente créée : la facture a été copiée comme modèle.', onDone));
      })}
    >
      <DetailLayout
        status={current && <DraftButton kind="RECURRING_INVOICE" item={current} type="Facture récurrente" feminine readOnly={readOnly} />}
        title={{ placeholder: 'Maintenance mensuelle…', ...form.getInputProps('label') }}
        focusTitle={!recurring}
        readOnly={readOnly}
        saving={recurring && !readOnly ? saving : undefined}
        main={
          <>
            <RuleRepetition
              weekly={false}
              allowNone={false}
              frequencies={RECURRING_INVOICE_FREQUENCIES}
              rule={values.recurrence}
              onChange={(recurrence) => form.setFieldValue('recurrence', recurrence)}
              onCommit={() => commit(['recurrence'])}
              start={values.startDate}
              openExceptions={(rule, onApply) => openRecurringExceptions({ rule, start: values.startDate, onApply })}
            />
            {form.errors.recurrence && <Input.Error>{form.errors.recurrence}</Input.Error>}
          </>
        }
        side={
          <PanelGroup title={PANEL_GROUPS.planning}>
            <DateField label="Première facture le" required {...form.getInputProps('startDate')} />
            {/* « En pause » on: nothing to issue (the schedule not active). */}
            <Switch label="En pause" {...pause} checked={!pause.checked} onChange={(event) => pause.onChange(!event.currentTarget.checked)} />
          </PanelGroup>
        }
        footer={!recurring && <FormActions onCancel={onDone} submitLabel="Créer" loading={create.isPending} />}
      />
    </form>
  );
}
