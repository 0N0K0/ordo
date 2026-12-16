import { DetailLayout, PanelGroup } from '../../../components/panels/DetailLayout';
import { NO_SUGGESTIONS, NO_TARGETS } from '../../../components/markdown/remark-references';
import { Checkbox, FileInput, Select, Text, TextInput } from '@mantine/core';
import { DateField } from '../../../components/inputs/DateField';
import { LabelField } from '../../../components/inputs/LabelField';
import { ACCOUNTING_DOCUMENT_TYPES, type AccountingDocumentType, importedDocumentSchema, round2, MONEY_DECIMALS } from '@ordo/shared';
import { FilePdfIcon, FileArrowUpIcon } from '@phosphor-icons/react';
import { parisToday } from '../../../lib/dates';
import { useAppForm } from '../../../hooks/use-app-form';
import { useFieldSave } from '../../../hooks/use-field-save';
import { formCallbacks } from '../../../components/feedback/form-feedback';
import { useCachedItem } from '../../../api/mutation';
import { GroupSaveButton } from '../../../components/actions/GroupSaveButton';
import { accountingQueryKey } from '../api';

import { useProjectTree } from '../../projects/api';
import { useImportedDocumentMutations, type ImportedDocument } from '../api/documents';
import { DOCUMENT_TYPE_LABELS } from '../lib/labels';
import { clientProjectOptions } from '../../projects/lib/tree';
import { treeSelectProps } from '../../../components/tree/tree-select';
import { AmountInput } from '../../../components/inputs/AmountInput';
import { FormDescription } from '../../../components/markdown/DescriptionSection';
import { FormActions } from '../../../components/dialogs/FormActions';
import { ClientSelect } from '../../projects/components/ClientSelect';
import { AccountSelectField } from '../../treasury/components/AccountSelectField';

interface FormValues extends Record<string, unknown> {
  type: AccountingDocumentType;
  number: string;
  issueDate: string;
  dueDate: string | null;
  clientId: string | null;
  clientName: string;
  projectId: string | null;
  label: string;
  totalNet: number;
  totalVat: number;
  totalGross: number;
  currency: string;
  note: string;
  settled: boolean;
  /** File chosen (null: the current one kept); not a field of the document. */
  file: File | null;
}

/** Fields of an imported document saved on leaving them, in its panel: texts. */
const ON_BLUR = ['number', 'label', 'clientName', 'note'] as const;

/** Totals: saved together by « Enregistrer » (HT and TVA give the TTC). */
const TOTALS = ['totalNet', 'totalVat', 'totalGross'] as const;

/**
 * Values of the form of an imported document, as it is (a new one: an invoice of today, settled).
 * @param {ImportedDocument} [document] Imported document, as the cache holds it. Optional.
 * @returns {FormValues} Values.
 */
const importedValues = (document?: ImportedDocument): FormValues => ({
  type: document?.type ?? 'INVOICE',
  number: document?.number ?? '',
  issueDate: document ? document.issueDate : parisToday(),
  dueDate: document?.dueDate ? document.dueDate : null,
  clientId: document?.clientId ?? null,
  clientName: document && !document.clientId ? document.clientName : '',
  projectId: document?.projectId ?? null,
  label: document?.label ?? '',
  totalNet: document?.totalNet ?? 0,
  totalVat: document?.totalVat ?? 0,
  totalGross: document?.totalGross ?? 0,
  currency: document?.currency ?? 'EUR',
  note: document?.note ?? '',
  // Documents issued before Ordo are mostly settled already.
  settled: document?.settled ?? true,
  file: null,
});

/**
 * Input of the API from the values of the form (without the file): the free client name only without a client of Ordo.
 * @param {FormValues} values Values.
 * @returns {Omit<FormValues, 'file' | 'clientName'> & { clientName: string | null }} Input.
 */
const importedInput = (values: FormValues) => {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { file: _file, ...input } = values;
  return { ...input, clientName: values.clientId ? null : values.clientName };
};

/**
 * Patch of an imported document from fields of its values changed (without the file, sent apart): its free client
 * name only without a client of Ordo, so sent again when its client changes.
 * @param {Partial<FormValues>} changes Fields changed.
 * @param {FormValues} previous Values before the change.
 * @returns {Partial<ReturnType<typeof importedInput>>} Patch.
 */
const importedPatch = (changes: Partial<FormValues>, previous: FormValues): Partial<ReturnType<typeof importedInput>> => {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { file: _file, ...fields } = changes;
  const values = { ...previous, ...changes };
  return { ...fields, ...((changes.clientId !== undefined || changes.clientName !== undefined) && { clientName: values.clientId ? null : values.clientName }) };
};

/**
 * Imported document of the cache, whatever query holds it (the list, the page of the document).
 * @param {ImportedDocument[] | ImportedDocument | null} data Data of a query.
 * @returns {readonly ImportedDocument[]} Documents.
 */
const importedOf = (data: ImportedDocument[] | ImportedDocument | null): readonly ImportedDocument[] => (Array.isArray(data) ? data : data ? [data] : []);

/**
 * Import of a quote or an invoice issued before Ordo: type, number, dates, client, project, totals and file.
 * Its lines are not imported: the file is the document. An invoice or a credit note has its account of collection
 * (« Compte d'encaissement », saved on its own as soon as chosen; a new one takes the account by default). A new import is a form with « Importer »; an existing one, its
 * panel, saves each field as soon as it changes, that field only (texts on leaving them, `useFieldSave`), a file
 * chosen too, the one of the cache followed; its totals, which only make sense together, by their « Enregistrer »
 * (`GroupSaveButton`); archived, it is read only. Laid out by `DetailLayout`: its number in the header, with what an
 * import is; its type, subject, client (or the name of one out of Ordo), project, file and description in the main
 * column; the groups « Dates » (date, due date), « Totaux » (currency, totals, their « Enregistrer ») and
 * « Encaissement » (settled, account of collection) on the side.
 * @param {{ document?: ImportedDocument, onDone: () => void }} props Component props.
 * @returns {JSX.Element} Form.
 */
export function ImportedDocumentForm({ document, onDone }: { document?: ImportedDocument; onDone: () => void }) {
  const { data: workspace } = useProjectTree();
  const { create, update, setCollectionAccount } = useImportedDocumentMutations();
  const base = useAppForm<FormValues>({
    initialValues: importedValues(document),
    schema: importedDocumentSchema,
  });
  const cached = useCachedItem([...accountingQueryKey, 'imported'], importedOf, (item: ImportedDocument) => item.id === document?.id);
  const current = document && (cached ?? document);
  const readOnly = Boolean(current?.archived);
  // A file chosen is sent with the values, once (it replaces the current one).
  const { form, saving, fieldProps, commit, group } = useFieldSave(base, {
    // eslint-disable-next-line no-restricted-syntax -- the fields changed only (`importedPatch`); its free client name is read from its client.
    save: document ? (changes, previous) => update.mutateAsync({ id: document.id, input: importedPatch(changes, previous), file: changes.file ?? null }) : null,
    schema: importedDocumentSchema,
    saved: current && importedValues(current),
    onBlur: ON_BLUR,
    together: TOTALS,
    togetherName: 'les totaux',
    readOnly,
  });
  const values = form.values;

  // A new import only: an existing document is saved field by field (Enter saves the text typed).
  const handleSubmit = form.onSubmit((input) => create.mutate({ input: importedInput(input), file: input.file }, formCallbacks(form, 'Document importé.', onDone)));

  return (
    <form onSubmit={handleSubmit} noValidate>
      <DetailLayout
        title={{ label: 'Numéro', ...form.getInputProps('number') }}
        focusTitle={!document}
        readOnly={readOnly}
        saving={document && !readOnly ? saving : undefined}
        notes={
          <Text size="sm" c="dimmed">
            Pour garder la trace d’un devis ou d’une facture émis ailleurs : ses informations principales et son PDF, sans ses lignes.
          </Text>
        }
        main={
          <>
            <Select
              label="Type"
              data={ACCOUNTING_DOCUMENT_TYPES.map((type) => ({
                value: type,
                label: DOCUMENT_TYPE_LABELS[type],
              }))}
              allowDeselect={false}
              {...form.getInputProps('type')}
            />
            <LabelField label="Objet" required={false} sticky={false} {...form.getInputProps('label')} />
            <ClientSelect clearable placeholder="Client d’Ordo" {...form.getInputProps('clientId')} onChange={(clientId) => form.setValues({ clientId, projectId: null })} />
            {values.clientId ? (
              <Select
                label="Projet"
                clearable
                searchable
                placeholder="Aucun"
                {...treeSelectProps(
                  clientProjectOptions(workspace, values.clientId ?? null, {
                    anyWhenNoClient: true,
                  }),
                )}
                {...form.getInputProps('projectId')}
              />
            ) : (
              <TextInput label="Ou nom du client" placeholder="S’il n’est pas dans Ordo" {...form.getInputProps('clientName')} />
            )}
            <FileInput
              label="Document"
              placeholder={document?.filename ?? 'PDF du devis ou de la facture'}
              description={document?.filename ? 'Choisir un fichier remplace le document actuel.' : undefined}
              leftSection={<FilePdfIcon aria-hidden />}
              accept="application/pdf,image/*"
              clearable
              {...form.getInputProps('file')}
            />
            <FormDescription field={fieldProps('note')} commit={() => commit(['note'])} targets={NO_TARGETS} suggestions={NO_SUGGESTIONS} readOnly={readOnly} minRows={2} />
          </>
        }
        side={
          <>
            <PanelGroup title="Dates">
              <DateField label="Date" required {...form.getInputProps('issueDate')} />
              <DateField label={values.type === 'QUOTE' ? 'Valable jusqu’au' : 'Échéance'} clearable {...form.getInputProps('dueDate')} />
            </PanelGroup>
            <PanelGroup title="Totaux">
              <Select label="Devise" data={['EUR', 'CHF', 'USD', 'GBP', 'CAD']} allowDeselect={false} {...form.getInputProps('currency')} />
              <AmountInput
                label="Total HT"
                decimals={MONEY_DECIMALS}
                currency={values.currency}
                {...form.getInputProps('totalNet')}
                onChange={(value) => {
                  const totalNet = typeof value === 'number' ? value : 0;
                  form.setValues({
                    totalNet,
                    totalGross: round2(totalNet + values.totalVat),
                  });
                }}
              />
              <AmountInput
                label="TVA"
                decimals={MONEY_DECIMALS}
                currency={values.currency}
                {...form.getInputProps('totalVat')}
                onChange={(value) => {
                  const totalVat = typeof value === 'number' ? value : 0;
                  form.setValues({
                    totalVat,
                    totalGross: round2(values.totalNet + totalVat),
                  });
                }}
              />
              <AmountInput label="Total TTC" decimals={MONEY_DECIMALS} currency={values.currency} description="Débours compris" {...form.getInputProps('totalGross')} />
              <GroupSaveButton group={group} />
            </PanelGroup>
            {values.type !== 'QUOTE' && (
              <PanelGroup title="Encaissement">
                <Checkbox
                  label="Déjà réglée hors trésorerie"
                  description="Décochez pour l’attendre dans le prévisionnel et le rattacher aux mouvements de trésorerie qui le règlent."
                  {...form.getInputProps('settled', { type: 'checkbox' })}
                />
                {/* A new one takes the account of collection by default; a quote has none. */}
                {current && (
                  <AccountSelectField
                    label="Compte d’encaissement"
                    placeholder="Aucun"
                    value={current.collectionAccountId ?? null}
                    save={(accountId) => setCollectionAccount.mutateAsync({ id: current.id, accountId })}
                    done="Compte d’encaissement enregistré."
                    readOnly={readOnly}
                  />
                )}
              </PanelGroup>
            )}
          </>
        }
        footer={!document && <FormActions onCancel={onDone} submitLabel="Importer" submitIcon={<FileArrowUpIcon aria-hidden />} loading={create.isPending} />}
      />
    </form>
  );
}
