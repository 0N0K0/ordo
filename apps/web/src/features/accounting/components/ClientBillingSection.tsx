import { SectionHeader } from '../../../components/page/SectionHeader';
import { SettingsSection } from '../../../components/settings/SettingsSection';
import { InlineActions } from '../../../components/actions/ActionsMenu';
import { ActionButton } from '../../../components/actions/ActionButton';
import { ListSkeleton } from '../../../components/feedback/Skeletons';
import { confirmDestructive } from '../../../components/dialogs/confirm-destructive';
import { openFormPanel } from '../../../components/panels/panels';
import { Anchor, Badge, Group, SimpleGrid, Stack, Text } from '@mantine/core';
import { addressLines, contactName, hasAddress, readPhones, type Address } from '@ordo/shared';
import { ContactLines } from '../../../components/people/ContactLines';
import { EyeIcon, PencilSimpleIcon, PlusIcon, TrashIcon, UserPlusIcon } from '@phosphor-icons/react';
import { countryName } from '../../../lib/countries';

import { useClientBilling, useClientPartyMutations, type ClientBilling, type ClientContact, type ClientService } from '../api';
import { ClientContactForm, ClientDetailsForm, ClientServiceForm } from './ClientPartyForms';
import { openContactForm } from './open-contact';
import { ArchivedBadge } from '../../../components/feedback/ArchivedBadge';
import { ShowArchivedSwitch } from '../../../components/filters/ShowArchivedSwitch';
import { archiveEntry } from '../../../components/actions/archive-entries';
import { useArchivedToggle } from '../../../hooks/use-archived-toggle';
import { useSlotSourceArchiving } from '../../calendar/api';
import { EXTERNAL_LINK } from '../../../components/actions/link-props';
import { CLIENT_KIND_LABELS } from '../lib/labels';
import { useLiveSource, type LiveSource } from '../../../hooks/use-live-value';

/** Props of a contact or a service: archived client, now and followed by the panels it opens. */
interface RowReadOnly {
  /** Archived client: read only. */
  readOnly: boolean;
  /** The same, followed by a panel opened before the client is archived elsewhere. */
  readOnlySource: LiveSource<boolean>;
}

/**
 * Address, email and phones, as text lines.
 * @param {{ address: unknown, email?: string | null, phones: unknown, website?: string | null }} props Contact information.
 * @returns {JSX.Element} Lines.
 */
function ContactInfo({ address, email, phones, website }: { address: unknown; email?: string | null; phones: unknown; website?: string | null }) {
  const postal = address as Address | null;
  return (
    <Stack gap={2}>
      {hasAddress(postal) &&
        addressLines(postal!, countryName).map((line) => (
          <Text key={line} size="sm">
            {line}
          </Text>
        ))}
      <ContactLines emails={email ? [{ label: '', address: email }] : []} phones={readPhones(phones)} />
      {/* Validated as http(s) by the API; checked again before becoming a link. */}
      {website &&
        (/^https?:\/\//i.test(website) ? (
          <Anchor href={website} {...EXTERNAL_LINK} size="sm">
            {website}
          </Anchor>
        ) : (
          <Text size="sm">{website}</Text>
        ))}
    </Stack>
  );
}

/**
 * One contact person: archived, read only until restored (« Restaurer » in its menu; archived and restored with the
 * contributor linked to it), still deletable unless its client is archived.
 * @param {{ client: ClientBilling, contact: ClientContact, readOnly: boolean }} props Component props (`readOnly`: archived client).
 * @returns {JSX.Element} Contact.
 */
function ContactRow({ client, contact, readOnly }: { client: ClientBilling; contact: ClientContact; readOnly: boolean }) {
  const { deleteContact } = useClientPartyMutations();
  const setArchived = useSlotSourceArchiving('CLIENT_CONTACT');
  const name = contactName(contact);
  const locked = readOnly || contact.archived;
  return (
    <Group justify="space-between" align="flex-start" wrap="nowrap">
      <Stack gap={0}>
        <Group gap="xs" wrap="nowrap">
          <Text size="sm" fw={600}>
            {name}
            {contact.jobTitle && (
              <Text span size="sm" c="dimmed" fw={400}>
                {' '}
                — {contact.jobTitle}
              </Text>
            )}
          </Text>
          {contact.archived && <ArchivedBadge size="xs" />}
        </Group>
        <ContactInfo address={null} email={contact.email} phones={contact.phones} />
      </Stack>
      <InlineActions
        name={name}
        items={[
          {
            label: locked ? 'Voir' : 'Modifier',
            icon: locked ? <EyeIcon aria-hidden /> : <PencilSimpleIcon aria-hidden />,
            onClick: () => openContactForm(client.id, contact.id, locked),
          },
          // The contact of an archived client stays as it is.
          !readOnly && archiveEntry({ archived: contact.archived, type: 'Contact', label: name }, setArchived, contact.id),
          // An archived contact stays deletable; the contact of an archived client does not.
          !readOnly && {
            label: 'Supprimer',
            icon: <TrashIcon aria-hidden />,
            danger: true,
            onClick: () =>
              confirmDestructive({ title: 'Supprimer le contact', risks: `${name} sera supprimé définitivement.`, run: () => deleteContact.mutateAsync(contact.id), done: 'Contact supprimé.' }),
          },
        ]}
      />
    </Group>
  );
}

/**
 * One service with its contacts.
 * @param {{ client: ClientBilling, service: ClientService, contacts: readonly ClientContact[] } & RowReadOnly} props Component props (`contacts`: those shown; `readOnly`: archived client).
 * @returns {JSX.Element} Service.
 */
function ServiceCard({ client, service, contacts: shown, readOnly, readOnlySource }: { client: ClientBilling; service: ClientService; contacts: readonly ClientContact[] } & RowReadOnly) {
  const { deleteService } = useClientPartyMutations();
  const contacts = shown.filter((contact) => contact.serviceId === service.id);
  return (
    <SettingsSection
      title={service.label}
      actions={
        <InlineActions
          name={service.label}
          items={[
            !readOnly && {
              label: 'Ajouter un contact',
              icon: <UserPlusIcon aria-hidden />,
              onClick: () => openFormPanel('Nouveau contact', (close) => <ClientContactForm client={client} serviceId={service.id} onDone={close} />),
            },
            {
              label: readOnly ? 'Voir' : 'Modifier',
              icon: readOnly ? <EyeIcon aria-hidden /> : <PencilSimpleIcon aria-hidden />,
              onClick: () => openFormPanel(readOnly ? 'Service' : 'Modifier le service', (close) => <ClientServiceForm clientId={client.id} service={service} onDone={close} readOnly={readOnlySource} />),
            },
            !readOnly && {
              label: 'Supprimer',
              icon: <TrashIcon aria-hidden />,
              danger: true,
              onClick: () =>
                confirmDestructive({
                  title: 'Supprimer le service',
                  risks: `Le service « ${service.label} » sera supprimé définitivement ; ses contacts restent rattachés au client.`,
                  run: () => deleteService.mutateAsync(service.id),
                  done: 'Service supprimé.',
                }),
            },
          ]}
        />
      }
    >
      <ContactInfo address={service.address} email={service.email} phones={service.phones} />
      {contacts.map((contact) => (
        <ContactRow key={contact.id} client={client} contact={contact} readOnly={readOnly} />
      ))}
    </SettingsSection>
  );
}

/**
 * Billing section of a client page: details (professional or individual, address, identifiers), services
 * and contacts (the archived ones hidden unless asked). Archived client: read only (the panels open read only, and an
 * open one turns read only when the client is archived elsewhere; nothing is added or removed).
 * @param {{ clientId: string, readOnly?: boolean }} props Component props.
 * @returns {JSX.Element} Section.
 */
export function ClientBillingSection({ clientId, readOnly = false }: { clientId: string; readOnly?: boolean }) {
  const { data: client, isPending } = useClientBilling(clientId);
  const readOnlySource = useLiveSource(readOnly);
  const { shown: contacts, toggle: archivedToggle } = useArchivedToggle(client?.contacts ?? []);
  if (isPending) return <ListSkeleton items={3} lines={2} />;
  if (!client) return null;
  const company = client.kind === 'COMPANY';
  const identifiers = [
    client.siren && `SIREN ${client.siren}`,
    client.siret && `SIRET ${client.siret}`,
    client.vatNumber && `TVA ${client.vatNumber}`,
    client.activityCode && `Activité ${client.activityCode}`,
  ].filter(Boolean);
  const looseContacts = contacts.filter((contact) => !contact.serviceId);

  return (
    <Stack gap="md">
      <SectionHeader
        title="Facturation"
        actions={
          <>
            <ShowArchivedSwitch {...archivedToggle} />
            <ActionButton
              priority="secondary"
              size="xs"
              icon={<PencilSimpleIcon aria-hidden />}
              onClick={() => openFormPanel('Coordonnées de facturation', () => <ClientDetailsForm client={client} readOnly={readOnlySource} />)}
            >
              Coordonnées
            </ActionButton>
            {!readOnly && (
              <>
                <ActionButton
                  priority="secondary"
                  size="xs"
                  icon={<PlusIcon aria-hidden />}
                  onClick={() => openFormPanel('Nouveau service', (close) => <ClientServiceForm clientId={client.id} onDone={close} />)}
                >
                  Nouveau service
                </ActionButton>
                <ActionButton
                  priority="secondary"
                  size="xs"
                  icon={<UserPlusIcon aria-hidden />}
                  onClick={() => openFormPanel('Nouveau contact', (close) => <ClientContactForm client={client} onDone={close} />)}
                >
                  Nouveau contact
                </ActionButton>
              </>
            )}
          </>
        }
      />
      {/* By the width of what holds it (the settings sidebar). */}
      <SimpleGrid type="container" cols={{ base: 1, '640px': 2 }} spacing="md">
        <SettingsSection
          title={
            <Group gap="xs">
              {company ? client.name : [client.firstName, client.lastName].filter(Boolean).join(' ') || client.name}
              <Badge size="sm" variant="light" color="gray">
                {CLIENT_KIND_LABELS[client.kind]}
              </Badge>
            </Group>
          }
        >
          <ContactInfo address={client.address} email={client.email} phones={client.phones} website={company ? client.website : null} />
          {identifiers.length > 0 && (
            <Text size="xs" c="dimmed">
              {identifiers.join(' · ')}
            </Text>
          )}
          {!hasAddress(client.address as Address | null) && (
            <Text size="xs" c="dimmed">
              Adresse de facturation à renseigner avant d’éditer des factures.
            </Text>
          )}
        </SettingsSection>
        {looseContacts.length > 0 && (
          <SettingsSection title="Contacts">
            {looseContacts.map((contact) => (
              <ContactRow key={contact.id} client={client} contact={contact} readOnly={readOnly} />
            ))}
          </SettingsSection>
        )}
        {client.services.map((service) => (
          <ServiceCard key={service.id} client={client} service={service} contacts={contacts} readOnly={readOnly} readOnlySource={readOnlySource} />
        ))}
      </SimpleGrid>
    </Stack>
  );
}
