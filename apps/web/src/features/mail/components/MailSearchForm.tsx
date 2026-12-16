import { LabeledField } from '../../../components/inputs/LabeledField';
import { SegmentedControl, Switch, Text, TextInput } from '@mantine/core';
import { listSelectProps } from '../../../components/items/item-look';
import { EMPTY_MAIL_SEARCH, mailSearchSchema, type MailSearchCriteria, type MailSearchInput } from '@ordo/shared';
import { useAppForm } from '../../../hooks/use-app-form';
import { formCallbacks } from '../../../components/feedback/form-feedback';
import { useFieldSave } from '../../../hooks/use-field-save';
import { useMailAccounts, useMailLabels, useMailSearches, useMailSearchMutations, type MailSearch } from '../api';
import { BatchMultiSelect } from '../../../components/inputs/BatchMultiSelect';
import { FormActions } from '../../../components/dialogs/FormActions';
import { unarchived } from '../../../lib/archive';
import { formRange } from '../../../components/inputs/date-range';
import { PeriodField } from '../../../components/inputs/PeriodField';
import { accountLabel } from '../lib/mail-format';
import { DetailLayout, PanelGroup } from '../../../components/panels/DetailLayout';
import { hasFieldError } from '../../../lib/form';

/** Fields of « Critères avancés ». */
const ADVANCED_FIELDS = ['from', 'to', 'subject', 'body', 'since', 'until', 'attachments'];

type SearchValues = MailSearchCriteria & { label: string } & Record<string, unknown>;

/**
 * Values of the form of a search folder.
 * @param {MailSearch} search Search folder.
 * @returns {SearchValues} Values.
 */
const searchValues = (search: MailSearch): SearchValues => ({ ...EMPTY_MAIL_SEARCH, ...(search.criteria as Partial<MailSearchCriteria>), label: search.label });

/**
 * Search folder: label, accounts, folders looked into, done state, flags, unread only, text. Kept in Ordo, it is
 * not created on the mail server. A new one is created by its button; an existing one is saved field by field, that
 * field only (its folder given back written in the cache; a criterion changed, its mails found again).
 * Laid out by `DetailLayout`: the label in the header; the text, the state, the flags and « Non lus seulement » in the
 * main column; the groups « Boîtes et dossiers » and « Critères avancés » (foldable) on the side.
 * @param {{ search?: MailSearch, initial?: MailSearchCriteria, onDone: (id?: string) => void }} props Search edited (none: new), criteria of a new one, and close (given the new id).
 * @returns {JSX.Element} Form.
 */
export function MailSearchForm({ search, initial, onDone }: { search?: MailSearch; initial?: MailSearchCriteria; onDone: (id?: string) => void }) {
  const { data: accounts } = useMailAccounts();
  const { data: labels } = useMailLabels();
  const { data: searches } = useMailSearches();
  const { create, update } = useMailSearchMutations();
  const current = search && (searches?.find((item) => item.id === search.id) ?? search);
  const criteria: MailSearchCriteria = { ...EMPTY_MAIL_SEARCH, ...(search ? (search.criteria as Partial<MailSearchCriteria>) : (initial ?? { state: 'todo' })) };
  const base = useAppForm<SearchValues>({
    initialValues: search ? searchValues(search) : { ...criteria, label: initial ? 'Recherche' : 'À traiter' },
    schema: mailSearchSchema,
  });
  const { form, saving } = useFieldSave(base, {
    save: search ? (changes) => update.mutateAsync({ id: search.id, input: changes as Partial<MailSearchInput> }) : null,
    schema: mailSearchSchema,
    saved: current && searchValues(current),
    onBlur: ['label', 'text', 'from', 'to', 'subject', 'body'],
  });
  const values = form.values;

  return (
    <form
      noValidate
      // A new folder only: an existing one is saved field by field (Enter saves the text typed).
      onSubmit={form.onSubmit((input) =>
        create.mutate(
          input as MailSearchInput,
          formCallbacks(form, 'Dossier de recherche créé.', (search: { id: string }) => onDone(search.id)),
        ),
      )}
    >
      <DetailLayout
        title={form.getInputProps('label')}
        focusTitle
        saving={search ? saving : undefined}
        notes={
          <Text size="sm" c="dimmed">
            Un dossier de recherche rassemble les mails qui répondent à ses critères, dans une ou plusieurs boîtes. Il n’existe que dans Ordo : rien n’est créé sur le serveur.
          </Text>
        }
        main={
          <>
            <TextInput label="Texte" description="Dans l’objet, les adresses ou le corps." placeholder="Facultatif" {...form.getInputProps('text')} />
            <LabeledField label="Mails">
              <SegmentedControl
                data={[
                  { value: 'todo', label: 'À traiter' },
                  { value: 'done', label: 'Traités' },
                  { value: 'all', label: 'Tous' },
                ]}
                value={values.state}
                onChange={(state) => form.setFieldValue('state', state as MailSearchCriteria['state'])}
              />
            </LabeledField>
            <BatchMultiSelect
              label="Drapeaux"
              description="Les mails ayant l’un de ces drapeaux."
              placeholder={values.labelIds.length ? undefined : 'Peu importe'}
              {...listSelectProps(labels ?? [], undefined, values.labelIds)}
              clearable
              {...form.getInputProps('labelIds')}
            />
            <Switch label="Non lus seulement" {...form.getInputProps('unread', { type: 'checkbox' })} />
          </>
        }
        side={
          <>
            <PanelGroup title="Boîtes et dossiers">
              <BatchMultiSelect
                label="Boîtes"
                placeholder={values.accountIds.length ? undefined : 'Toutes les boîtes'}
                data={unarchived(accounts ?? [], values.accountIds).map((account) => ({ value: account.id, label: accountLabel(account) }))}
                clearable
                {...form.getInputProps('accountIds')}
              />
              <LabeledField label="Dossiers">
                <SegmentedControl
                  orientation="vertical"
                  fullWidth
                  data={[
                    { value: 'inbox', label: 'Réception' },
                    // The mails of a project: its sent mails too.
                    { value: 'all', label: criteria.projectId ? 'Tous (hors corbeille, spam, brouillons)' : 'Tous (hors corbeille, spam, brouillons, envoyés)' },
                    ...(criteria.scope === 'folder' && criteria.folder ? [{ value: 'folder', label: `Dossier ${criteria.folder}` }] : []),
                  ]}
                  value={values.scope}
                  onChange={(scope) => form.setValues({ scope: scope as MailSearchCriteria['scope'], folder: scope === 'folder' ? criteria.folder : null })}
                />
              </LabeledField>
            </PanelGroup>
            <PanelGroup
              title="Critères avancés"
              collapsible
              invalid={hasFieldError(form.errors, ADVANCED_FIELDS)}
              summary={[values.from, values.to, values.subject, values.body, (values.since || values.until) && 'Reçu', values.attachments && 'Avec pièce jointe']}
            >
              <TextInput label="De" placeholder="Nom ou adresse" {...form.getInputProps('from')} />
              <TextInput label="À" placeholder="Nom ou adresse" {...form.getInputProps('to')} />
              <TextInput label="Objet" {...form.getInputProps('subject')} />
              <TextInput label="Corps" {...form.getInputProps('body')} />
              <PeriodField label="Reçu" {...formRange(form, 'since', 'until')} />
              <Switch label="Avec pièce jointe" {...form.getInputProps('attachments', { type: 'checkbox' })} />
            </PanelGroup>
          </>
        }
        footer={!search && <FormActions onCancel={() => onDone()} submitLabel="Créer" loading={create.isPending} />}
      />
    </form>
  );
}
