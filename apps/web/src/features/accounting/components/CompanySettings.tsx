import { NoticeAlert } from '../../../components/feedback/NoticeAlert';
import { FormSkeleton } from '../../../components/feedback/Skeletons';
import { Autocomplete, Avatar, Fieldset, FileButton, Group, Select, SimpleGrid, Stack, Switch, Table, Text, Textarea, TextInput } from '@mantine/core';
import { NumberField } from '../../../components/inputs/NumberField';
import { companyProfileSchema, DOCUMENT_PREFIXES, documentNumber, LATE_INTEREST_PRESETS, PAYMENT_METHOD_PRESETS, PAYMENT_TERMS_PRESETS, type CompanyProfileInput } from '@ordo/shared';
import { UploadSimpleIcon, FloppyDiskIcon, TrashIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { AddressFields } from '../../../components/address/AddressFields';
import { useAppForm } from '../../../hooks/use-app-form';
import { useFieldSave } from '../../../hooks/use-field-save';
import { nestedErrors } from '../../../lib/form';
import { SaveStatus } from '../../../components/feedback/SaveStatus';
import { ON_ERROR, toastCallbacks } from '../../../components/feedback/notify';
import { useCompanyMutations, useCompanyProfile, useDocumentSequences, type AccountingDocumentType, type CompanyProfile } from '../api';
import { DOCUMENT_TYPE_LABELS } from '../lib/labels';
import { parisToday, yearOfDay } from '../../../lib/dates';
import { SettingsSection } from '../../../components/settings/SettingsSection';
import { useTreasuryAccounts, useTreasuryMutations } from '../../treasury/api';
import { accountWithRole } from '../../treasury/lib/account-balances';
import { AccountSelectField } from '../../treasury/components/AccountSelectField';
import { ActionButton } from '../../../components/actions/ActionButton';

type FormValues = CompanyProfileInput & Record<string, unknown>;

/**
 * Form values of a profile (empty strings for missing texts).
 * @param {CompanyProfile} profile Profile.
 * @returns {FormValues} Values.
 */
function companyValues(profile: CompanyProfile): FormValues {
  return {
    name: profile.name,
    contact: profile.contact,
    legalForm: profile.legalForm ?? '',
    capital: profile.capital ?? '',
    registration: profile.registration ?? '',
    siren: profile.siren ?? '',
    siret: profile.siret ?? '',
    activityCode: profile.activityCode ?? '',
    vatNumber: profile.vatNumber ?? '',
    vatApplicable: profile.vatApplicable,
    vatExemptionText: profile.vatExemptionText,
    address: (profile.address as CompanyProfileInput['address']) ?? null,
    email: profile.email ?? '',
    phone: profile.phone ?? '',
    website: profile.website ?? '',
    bankName: profile.bankName ?? '',
    accountHolder: profile.accountHolder ?? '',
    iban: profile.iban ?? '',
    bic: profile.bic ?? '',
    paymentTerms: profile.paymentTerms,
    paymentDays: profile.paymentDays,
    paymentMethods: profile.paymentMethods,
    lateInterest: profile.lateInterest,
    otherMentions: profile.otherMentions,
    referenceLabel: profile.referenceLabel,
    quoteValidityDays: profile.quoteValidityDays,
  };
}

/** Fields of the profile saved on leaving them: texts, numbers and the address. */
const ON_BLUR = [
  'name',
  'contact',
  'legalForm',
  'capital',
  'registration',
  'siren',
  'siret',
  'activityCode',
  'vatNumber',
  'vatExemptionText',
  'address',
  'email',
  'phone',
  'website',
  'bankName',
  'accountHolder',
  'iban',
  'bic',
  'paymentTerms',
  'paymentDays',
  'paymentMethods',
  'lateInterest',
  'otherMentions',
  'referenceLabel',
  'quoteValidityDays',
] as const;

/**
 * Business profile: identity, address, contact, VAT, bank details, default terms and mentions. Each field is saved as
 * soon as it changes, that field only (texts, numbers and the address on leaving them, `useFieldSave`), the profile of
 * the cache followed.
 * @param {{ profile: CompanyProfile }} props Current profile.
 * @returns {JSX.Element} Form.
 */
function CompanyForm({ profile }: { profile: CompanyProfile }) {
  const { update, setLogo } = useCompanyMutations();
  const base = useAppForm<FormValues>({
    initialValues: companyValues(profile),
    schema: companyProfileSchema,
  });
  const { form, saving, fieldProps } = useFieldSave(base, {
    save: (changes) => update.mutateAsync(changes as Partial<CompanyProfileInput>),
    schema: companyProfileSchema,
    saved: companyValues(profile),
    onBlur: ON_BLUR,
  });
  const addressErrors = nestedErrors(form.errors, 'address');

  // Enter in a text saves it (the fields are saved one by one).
  const handleSubmit = form.onSubmit(() => undefined);

  return (
    <form onSubmit={handleSubmit} noValidate>
      <Stack gap="lg">
        <SaveStatus saving={saving} />
        <Fieldset legend="Identité">
          <Stack gap="sm">
            <Group gap="md" align="center">
              <Avatar src={profile.logoUrl} size={64} radius="sm" color="initials" name={profile.name || 'Logo'} />
              <Stack gap={4}>
                <Group gap="xs">
                  <FileButton accept="image/png,image/jpeg" onChange={(file) => file && setLogo.mutate(file, toastCallbacks('Logo enregistré.'))}>
                    {(props) => (
                      <ActionButton priority="secondary" size="xs" icon={<UploadSimpleIcon aria-hidden />} loading={setLogo.isPending} {...props}>
                        {profile.logoUrl ? 'Changer le logo' : 'Ajouter un logo'}
                      </ActionButton>
                    )}
                  </FileButton>
                  {profile.logoUrl && (
                    <ActionButton priority="tertiary" danger icon={<TrashIcon aria-hidden />} onClick={() => setLogo.mutate(null, ON_ERROR)}>
                      Retirer
                    </ActionButton>
                  )}
                </Group>
                <Text size="xs" c="dimmed">
                  PNG ou JPEG, imprimé en haut des documents.
                </Text>
              </Stack>
            </Group>
            <SimpleGrid type="container" cols={{ base: 1, '560px': 3 }} spacing="sm">
              <TextInput label="Nom de la société" required {...form.getInputProps('name')} />
              <TextInput label="Forme juridique" placeholder="SASU, EURL, EI, micro-entreprise…" {...form.getInputProps('legalForm')} />
              <TextInput label="Capital" placeholder="1 000 €" {...form.getInputProps('capital')} />
              <TextInput label="SIREN" {...form.getInputProps('siren')} />
              <TextInput label="SIRET" {...form.getInputProps('siret')} />
              <TextInput label="Code NAF / APE" placeholder="62.01Z" {...form.getInputProps('activityCode')} />
            </SimpleGrid>
            <TextInput label="Immatriculation" placeholder="RCS Paris 123 456 789, RM…" {...form.getInputProps('registration')} />
          </Stack>
        </Fieldset>

        <AddressFields legend="Adresse" {...fieldProps('address')} errors={addressErrors} />

        <Fieldset legend="Coordonnées">
          <TextInput label="Nom du contact" {...form.getInputProps('contact')} />
          <SimpleGrid type="container" cols={{ base: 1, '560px': 3 }} spacing="sm">
            <TextInput label="Email" {...form.getInputProps('email')} />
            <TextInput label="Téléphone" {...form.getInputProps('phone')} />
            <TextInput label="Site internet" placeholder="https://…" {...form.getInputProps('website')} />
          </SimpleGrid>
        </Fieldset>

        <Fieldset legend="TVA">
          <Stack gap="sm">
            <Switch
              label="TVA non applicable"
              description="Franchise en base : pas de TVA sur les documents, la mention ci-dessous est imprimée."
              checked={!form.values.vatApplicable}
              onChange={(event) => form.setFieldValue('vatApplicable', !event.currentTarget.checked)}
            />
            {form.values.vatApplicable ? (
              <TextInput label="Numéro de TVA intracommunautaire" placeholder="FR12345678901" {...form.getInputProps('vatNumber')} />
            ) : (
              <TextInput label="Mention" {...form.getInputProps('vatExemptionText')} />
            )}
          </Stack>
        </Fieldset>

        <Fieldset legend="Banque (RIB)">
          <SimpleGrid type="container" cols={{ base: 1, '400px': 2 }} spacing="sm">
            <TextInput label="Titulaire du compte" {...form.getInputProps('accountHolder')} />
            <TextInput label="Banque" {...form.getInputProps('bankName')} />
            <TextInput label="IBAN" {...form.getInputProps('iban')} />
            <TextInput label="BIC" {...form.getInputProps('bic')} />
          </SimpleGrid>
        </Fieldset>

        <Fieldset legend="Conditions et mentions par défaut">
          <Stack gap="sm">
            <Text size="xs" c="dimmed">
              Reprises dans chaque nouveau document, où elles restent modifiables.
            </Text>
            <SimpleGrid type="container" cols={{ base: 1, '560px': 3 }} spacing="sm">
              <NumberField label="Échéance des factures" description="Si les conditions ne la donnent pas." suffix=" jours" allowDecimal={false} min={0} max={365} {...form.getInputProps('paymentDays')} />
              <NumberField label="Validité des devis" suffix=" jours" allowDecimal={false} min={1} max={365} {...form.getInputProps('quoteValidityDays')} />
              <TextInput label="Libellé de la référence client" placeholder="Référence dossier, bon de commande…" {...form.getInputProps('referenceLabel')} />
            </SimpleGrid>
            <SimpleGrid type="container" cols={{ base: 1, '560px': 3 }} spacing="sm">
              <Autocomplete label="Conditions de règlement" placeholder="À réception" data={PAYMENT_TERMS_PRESETS} {...form.getInputProps('paymentTerms')} />
              <Autocomplete label="Mode de règlement" placeholder="Virement bancaire" data={PAYMENT_METHOD_PRESETS} {...form.getInputProps('paymentMethods')} />
              <Autocomplete label="Intérêts de retard" placeholder="Taux d’intérêt légal en vigueur" data={LATE_INTEREST_PRESETS} {...form.getInputProps('lateInterest')} />
            </SimpleGrid>
            <Text size="xs" c="dimmed">
              Choisissez ou complétez. « À réception », « À 30 jours », « À 45 jours fin de mois »… donnent aussi l’échéance des factures. L’indemnité forfaitaire de 40 € est ajoutée d’office pour les
              clients professionnels.
            </Text>
            <Textarea label="Autres mentions" autosize minRows={2} {...form.getInputProps('otherMentions')} />
          </Stack>
        </Fieldset>
      </Stack>
    </form>
  );
}

/**
 * A next number that leaves a gap after the last one Ordo gave this year (none given yet: a numbering started elsewhere
 * goes on, no gap).
 * @param {number} minimum Lowest number allowed (the last one given + 1).
 * @param {number} next Next number chosen.
 * @returns {boolean} A gap.
 */
const sequenceGap = (minimum: number, next: number): boolean => minimum > 1 && next > minimum;

/**
 * Numbering of the year: the next number of each document type, to go on with a numbering started
 * elsewhere. Numbers already given cannot be given again.
 * @returns {JSX.Element} Section.
 */
function NumberingSettings() {
  const currentYear = yearOfDay(parisToday());
  const [year, setYear] = useState(currentYear);
  const { data: sequences, isPending } = useDocumentSequences(year);
  const { setSequence } = useCompanyMutations();
  const [edits, setEdits] = useState<Partial<Record<AccountingDocumentType, number>>>({});

  return (
    <SettingsSection
      title="Numérotation"
      description={<>Numéro du prochain document définitif de chaque type. Les brouillons n’ont pas de numéro : il est attribué à la validation, sans trou.</>}
      actions={
        <>
          <Select
            aria-label="Année"
            w={110}
            data={[currentYear - 1, currentYear, currentYear + 1].map(String)}
            value={String(year)}
            onChange={(value) => {
              setYear(Number(value));
              setEdits({});
            }}
            allowDeselect={false}
          />
        </>
      }
    >
      {isPending ? (
        <FormSkeleton fields={3} />
      ) : (
        <Table>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Document</Table.Th>
              <Table.Th>Prochain numéro</Table.Th>
              <Table.Th>Aperçu</Table.Th>
              <Table.Th />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {sequences?.map((sequence) => {
              const value = edits[sequence.type] ?? sequence.nextNumber;
              return (
                <Table.Tr key={sequence.type}>
                  <Table.Td>
                    {DOCUMENT_TYPE_LABELS[sequence.type]} ({DOCUMENT_PREFIXES[sequence.type]})
                  </Table.Td>
                  <Table.Td>
                    <NumberField
                      aria-label={`Prochain numéro — ${DOCUMENT_TYPE_LABELS[sequence.type]}`}
                      w={120}
                      allowDecimal={false}
                      min={sequence.minimum}
                      max={99_999}
                      value={value}
                      onChange={(next) => typeof next === 'number' && setEdits({ ...edits, [sequence.type]: next })}
                    />
                  </Table.Td>
                  <Table.Td ff="monospace">{documentNumber(sequence.type, year, value)}</Table.Td>
                  <Table.Td>
                    <ActionButton
                      priority="secondary"
                      size="xs"
                      disabled={value === sequence.nextNumber}
                      icon={<FloppyDiskIcon aria-hidden />}
                      onClick={() => setSequence.mutate({ type: sequence.type, year, nextNumber: value }, toastCallbacks('Numérotation enregistrée.'))}
                    >
                      Enregistrer
                    </ActionButton>
                  </Table.Td>
                </Table.Tr>
              );
            })}
          </Table.Tbody>
        </Table>
      )}
      {sequences
        ?.filter((sequence) => sequenceGap(sequence.minimum, edits[sequence.type] ?? sequence.nextNumber))
        .map((sequence) => (
          <NoticeAlert key={sequence.type} kind="warning" mt="md">
            {DOCUMENT_TYPE_LABELS[sequence.type]} : ce numéro laisse un trou après le n° {sequence.minimum - 1}. La numérotation des documents doit se suivre sans trou.
          </NoticeAlert>
        ))}
    </SettingsSection>
  );
}

/**
 * Settings of the business: profile printed on the accounting documents, and numbering.
 * @returns {JSX.Element} Settings.
 */
export function CompanySettings() {
  const { data: profile, isPending } = useCompanyProfile();
  return (
    <Stack gap="lg">
      <SettingsSection title="Ma société" description="Imprimée sur les devis, factures et avoirs.">
        {!isPending && profile && !profile.name && <NoticeAlert kind="info">Renseignez au moins le nom de la société avant d’éditer des documents.</NoticeAlert>}
        {isPending || !profile ? <FormSkeleton fields={8} /> : <CompanyForm profile={profile} />}
      </SettingsSection>
      <DefaultCollectionSetting />
      <NumberingSettings />
    </Stack>
  );
}

/**
 * Account new invoices and credit notes are collected on (their « Compte d'encaissement »), proposed by « Enregistrer un
 * paiement » for a document without one; a role of the account, saved as soon as it is chosen.
 * @returns {JSX.Element} Section.
 */
function DefaultCollectionSetting() {
  const { data: accounts } = useTreasuryAccounts();
  const { setDefaultCollectionAccount } = useTreasuryMutations();
  return (
    <SettingsSection title="Encaissement" description="Les nouvelles factures et les nouveaux avoirs sont à encaisser sur ce compte (modifiable sur chacun) ; « Enregistrer un paiement » le propose.">
      <AccountSelectField
        label="Compte d’encaissement par défaut"
        placeholder="Aucun"
        value={accountWithRole(accounts ?? [], 'defaultCollection')?.id ?? null}
        save={(accountId) => setDefaultCollectionAccount.mutateAsync(accountId)}
        done="Compte d’encaissement par défaut enregistré."
      />
    </SettingsSection>
  );
}
