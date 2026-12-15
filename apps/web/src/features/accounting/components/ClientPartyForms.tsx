import { SegmentedControl, Select, Text, TextInput, type TextInputProps } from '@mantine/core';
import { clientContactSchema, clientDetailsSchema, clientServiceSchema, contactName, type Address, type Phone } from '@ordo/shared';
import { AddressFields } from '../../../components/address/AddressFields';
import { ContactListField } from '../../../components/inputs/ContactListField';
import { useAppForm } from '../../../hooks/use-app-form';
import { useFieldSave } from '../../../hooks/use-field-save';
import { nestedErrors } from '../../../lib/form';
import { formCallbacks } from '../../../components/feedback/form-feedback';
import { FormSkeleton } from '../../../components/feedback/Skeletons';

import { useClientBilling, useClientPartyMutations, type ClientBilling, type ClientContact, type ClientService } from '../api';
import { FormActions } from '../../../components/dialogs/FormActions';
import { CLIENT_KIND_LABELS } from '../lib/labels';
import { useProjectTree } from '../../projects/api';
import { useLiveValue, type LiveSource } from '../../../hooks/use-live-value';
import { DetailLayout, PanelGroup } from '../../../components/panels/DetailLayout';
import { PANEL_GROUPS } from '../../../components/panels/panel-groups';

interface DetailsValues extends Record<string, unknown> {
  kind: 'COMPANY' | 'INDIVIDUAL';
  firstName: string;
  lastName: string;
  address: Address | null;
  email: string;
  phones: Phone[];
  website: string;
  vatNumber: string;
  siren: string;
  siret: string;
  activityCode: string;
}

/**
 * Values of the billing details of a client.
 * @param {ClientBilling} client Client, as the cache holds it.
 * @returns {DetailsValues} Values.
 */
const detailsValues = (client: ClientBilling): DetailsValues => ({
  kind: client.kind,
  firstName: client.firstName ?? '',
  lastName: client.lastName ?? '',
  address: (client.address as Address | null) ?? null,
  email: client.email ?? '',
  phones: (client.phones as Phone[]) ?? [],
  website: client.website ?? '',
  vatNumber: client.vatNumber ?? '',
  siren: client.siren ?? '',
  siret: client.siret ?? '',
  activityCode: client.activityCode ?? '',
});

/** Fields of the details, a service or a contact saved on leaving them: texts, the address, the phones. */
const DETAILS_ON_BLUR = ['firstName', 'lastName', 'address', 'email', 'phones', 'website', 'vatNumber', 'siren', 'siret', 'activityCode'] as const;

/** Props of the panels of a client's details, services and contacts. */
interface PartyPanelProps {
  /** Archived client: read only, followed while the panel is open (archived elsewhere). Optional. Default = not read only. */
  readOnly?: LiveSource<boolean>;
}

/**
 * Billing details of a client: professional (identifiers, website) or individual (first and last name),
 * address, email and phones. Each field is saved as soon as it changes, that field only (texts, the address and the
 * phones on leaving them, `useFieldSave`), the client of the cache followed. Laid out by `DetailLayout`: the name of
 * the client in the header (fixed, edited in `ClientForm`, read from the project tree); its kind, its name (an individual) and its address in the main column; the groups
 * « Coordonnées » (email, website, phones) and « Identifiants » (a company) on the side.
 * @param {{ client: ClientBilling } & PartyPanelProps} props Component props.
 * @returns {JSX.Element} Panel.
 */
export function ClientDetailsForm({ client, readOnly: readOnlySource }: { client: ClientBilling } & PartyPanelProps) {
  const readOnly = useLiveValue(readOnlySource) ?? false;
  const { updateDetails } = useClientPartyMutations();
  const { data: cached } = useClientBilling(client.id);
  const base = useAppForm<DetailsValues>({ initialValues: detailsValues(client), schema: clientDetailsSchema });
  const { form, saving, fieldProps } = useFieldSave(base, {
    save: (changes) => updateDetails.mutateAsync({ id: client.id, input: changes }),
    schema: clientDetailsSchema,
    saved: detailsValues(cached ?? client),
    onBlur: DETAILS_ON_BLUR,
    readOnly,
  });
  const company = form.values.kind === 'COMPANY';
  // Its name is edited in its own form (`ClientForm`), which writes the project tree: read there, followed.
  const { data: workspace } = useProjectTree();
  const name = workspace?.clients.find((item) => item.id === client.id)?.name ?? (cached ?? client).name;

  return (
    <form noValidate onSubmit={form.onSubmit(() => undefined)}>
      <DetailLayout
        title={name}
        readOnly={readOnly}
        saving={readOnly ? undefined : saving}
        main={
          <>
            <SegmentedControl
              data={Object.entries(CLIENT_KIND_LABELS).map(([value, label]) => ({ value, label }))}
              value={form.values.kind}
              onChange={(kind) => form.setFieldValue('kind', kind as DetailsValues['kind'])}
              aria-label="Type de client"
            />
            {!company && (
              <>
                <TextInput label="Prénom" {...form.getInputProps('firstName')} />
                <TextInput label="Nom" {...form.getInputProps('lastName')} />
              </>
            )}
            <AddressFields legend="Adresse de facturation" {...fieldProps('address')} errors={nestedErrors(form.errors, 'address')} />
          </>
        }
        side={
          <>
            <PanelGroup title={PANEL_GROUPS.contact}>
              <TextInput label="Email" {...form.getInputProps('email')} />
              {company && <TextInput label="Site internet" placeholder="https://…" {...form.getInputProps('website')} />}
              <ContactListField kind="phones" {...fieldProps('phones')} errors={nestedErrors(form.errors, 'phones')} />
            </PanelGroup>
            {company && (
              <PanelGroup title="Identifiants">
                <TextInput label="Numéro de TVA" placeholder="FR12345678901" {...form.getInputProps('vatNumber')} />
                <TextInput label="Code d’activité" description="NAF (France), NACE (UE), NOGA (Suisse)…" {...form.getInputProps('activityCode')} />
                <TextInput label="SIREN" {...form.getInputProps('siren')} />
                <TextInput label="SIRET" {...form.getInputProps('siret')} />
              </PanelGroup>
            )}
          </>
        }
      />
    </form>
  );
}

/** Binding of the phones of a service or a contact (`fieldProps('phones')` and their errors). */
interface PhonesBinding {
  value: Phone[];
  onChange: (value: Phone[]) => void;
  onBlur?: () => void;
  errors?: Record<string, string | undefined>;
}

/**
 * « Coordonnées » of a service or a contact: its email and phones.
 * @param {{ email: TextInputProps, phones: PhonesBinding }} props Bindings of the two fields.
 * @returns {JSX.Element} Group.
 */
function ContactGroup({ email, phones }: { email: TextInputProps; phones: PhonesBinding }) {
  return (
    <PanelGroup title={PANEL_GROUPS.contact}>
      <TextInput label="Email" {...email} />
      <ContactListField kind="phones" {...phones} />
    </PanelGroup>
  );
}

interface ServiceValues extends Record<string, unknown> {
  label: string;
  address: Address | null;
  email: string;
  phones: Phone[];
}

/**
 * Values of a service of a client (a new one: empty).
 * @param {ClientService} [service] Service, as the cache holds it. Optional.
 * @returns {ServiceValues} Values.
 */
const serviceValues = (service?: ClientService): ServiceValues => ({
  label: service?.label ?? '',
  address: (service?.address as Address | null) ?? null,
  email: service?.email ?? '',
  phones: (service?.phones as Phone[]) ?? [],
});

/**
 * Service (department, branch) of a client. A new one is a form with « Ajouter »; an existing one, its panel, saves
 * each field on leaving it, that field only (`useFieldSave`), the one of the cache followed. Laid out by
 * `DetailLayout`: its label in the header; its address in the main column; the group « Coordonnées » (email, phones)
 * on the side.
 * @param {{ clientId: string, service?: ClientService, onDone: () => void } & PartyPanelProps} props Component props.
 * @returns {JSX.Element} Form.
 */
export function ClientServiceForm({ clientId, service, onDone, readOnly: readOnlySource }: { clientId: string; service?: ClientService; onDone: () => void } & PartyPanelProps) {
  const readOnly = useLiveValue(readOnlySource) ?? false;
  const { createService, updateService } = useClientPartyMutations();
  const { data: client } = useClientBilling(clientId);
  const base = useAppForm<ServiceValues>({ initialValues: serviceValues(service), schema: clientServiceSchema });
  const current = service && (client?.services.find((item) => item.id === service.id) ?? service);
  const { form, saving, fieldProps } = useFieldSave(base, {
    save: service ? (changes) => updateService.mutateAsync({ id: service.id, input: changes }) : null,
    schema: clientServiceSchema,
    saved: current && serviceValues(current),
    onBlur: ['label', 'address', 'email', 'phones'],
    readOnly,
  });
  return (
    // A new service only: an existing one is saved field by field (Enter saves the text typed).
    <form noValidate onSubmit={form.onSubmit((input) => createService.mutate({ clientId, input }, formCallbacks(form, 'Service ajouté.', onDone)))}>
      <DetailLayout
        title={{ label: 'Libellé du service', placeholder: 'Comptabilité, agence de Lyon…', ...form.getInputProps('label') }}
        focusTitle={!service}
        readOnly={readOnly}
        saving={service && !readOnly ? saving : undefined}
        main={<AddressFields legend="Adresse" {...fieldProps('address')} errors={nestedErrors(form.errors, 'address')} />}
        side={<ContactGroup email={form.getInputProps('email')} phones={{ ...fieldProps('phones'), errors: nestedErrors(form.errors, 'phones') }} />}
        footer={!service && <FormActions onCancel={onDone} loading={createService.isPending} submitLabel="Ajouter" />}
      />
    </form>
  );
}

interface ContactValues extends Record<string, unknown> {
  serviceId: string | null;
  firstName: string;
  lastName: string;
  email: string;
  jobTitle: string;
  phones: Phone[];
}

/**
 * Values of a contact of a client (a new one: empty, in the service given).
 * @param {ClientContact} [contact] Contact, as the cache holds it. Optional.
 * @param {string | null} [serviceId] Service of a new contact. Optional.
 * @returns {ContactValues} Values.
 */
const contactValues = (contact?: ClientContact, serviceId?: string | null): ContactValues => ({
  serviceId: contact ? (contact.serviceId ?? null) : (serviceId ?? null),
  firstName: contact?.firstName ?? '',
  lastName: contact?.lastName ?? '',
  email: contact?.email ?? '',
  jobTitle: contact?.jobTitle ?? '',
  phones: (contact?.phones as Phone[]) ?? [],
});

/**
 * Contact person at a client, possibly in one of its services. A new one is a form with « Ajouter »; an existing one,
 * its panel, saves each field as soon as it changes, that field only (texts and phones on leaving them, `useFieldSave`),
 * the one of the cache followed; read only while it or its client is archived. Laid out by `DetailLayout`: its name in
 * the header (fixed, read from its fields); its first and last names, job title and service in the main column; the
 * group « Coordonnées » (email, phones) on the side.
 * @param {{ client: ClientBilling, contact?: ClientContact, serviceId?: string | null, onDone: () => void } & PartyPanelProps} props Component props.
 * @returns {JSX.Element} Form.
 */
export function ClientContactForm({
  client,
  contact,
  serviceId,
  onDone,
  readOnly: readOnlySource,
}: { client: ClientBilling; contact?: ClientContact; serviceId?: string | null; onDone: () => void } & PartyPanelProps) {
  const { createContact, updateContact } = useClientPartyMutations();
  const { data: cached } = useClientBilling(client.id);
  const base = useAppForm<ContactValues>({ initialValues: contactValues(contact, serviceId), schema: clientContactSchema });
  const current = contact && (cached?.contacts.find((item) => item.id === contact.id) ?? contact);
  const readOnly = Boolean(useLiveValue(readOnlySource) || (cached ?? client).archived || current?.archived);
  const services = (cached ?? client).services;
  const { form, saving, fieldProps } = useFieldSave(base, {
    save: contact ? (changes) => updateContact.mutateAsync({ id: contact.id, input: changes }) : null,
    schema: clientContactSchema,
    saved: current && contactValues(current),
    onBlur: ['firstName', 'lastName', 'email', 'jobTitle', 'phones'],
    readOnly,
  });
  return (
    // A new contact only: an existing one is saved field by field (Enter saves the text typed).
    <form noValidate onSubmit={form.onSubmit((input) => createContact.mutate({ clientId: client.id, input }, formCallbacks(form, 'Contact ajouté.', onDone)))}>
      <DetailLayout
        title={contactName(form.values).trim() || 'Nouveau contact'}
        readOnly={readOnly}
        saving={contact && !readOnly ? saving : undefined}
        main={
          <>
            <TextInput label="Prénom" required data-autofocus={contact ? undefined : true} {...form.getInputProps('firstName')} />
            <TextInput label="Nom" required {...form.getInputProps('lastName')} />
            <TextInput label="Fonction" {...form.getInputProps('jobTitle')} />
            <Select
              label="Service"
              placeholder={services.length ? 'Aucun (client)' : 'Aucun service'}
              data={services.map((service) => ({ value: service.id, label: service.label }))}
              clearable
              disabled={services.length === 0}
              {...form.getInputProps('serviceId')}
            />
            {client.kind === 'INDIVIDUAL' && (
              <Text size="xs" c="dimmed">
                Client particulier : les contacts servent surtout aux proches ou aux intermédiaires.
              </Text>
            )}
          </>
        }
        side={<ContactGroup email={form.getInputProps('email')} phones={{ ...fieldProps('phones'), errors: nestedErrors(form.errors, 'phones') }} />}
        footer={!contact && <FormActions onCancel={onDone} loading={createContact.isPending} submitLabel="Ajouter" />}
      />
    </form>
  );
}

/**
 * Panel of an existing contact, its client loaded (from the client page, or from the contributor linked to it).
 * @param {{ clientId: string, contactId: string, onDone: () => void }} props Component props.
 * @returns {JSX.Element | null} Form, a skeleton while loading, nothing when the contact is gone.
 */
export function ContactPanel({ clientId, contactId, onDone }: { clientId: string; contactId: string; onDone: () => void }) {
  const { data: client, isPending } = useClientBilling(clientId);
  if (isPending) return <FormSkeleton />;
  const contact = client?.contacts.find((item) => item.id === contactId);
  if (!client || !contact) return null;
  return <ClientContactForm client={client} contact={contact} onDone={onDone} />;
}
