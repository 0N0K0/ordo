import { accountingDocumentKey, accountingQueryKey, tasksQueryKey } from '../../../api/query-keys';
import { useQuery } from '@tanstack/react-query';
import { patchQuery, touchedKeys, useInvalidatingMutation } from '../../../api/mutation';
import { replacedById } from '../../../lib/sets';
import { graphql } from '../../../graphql';
import type {
  AccountingDocumentType,
  ClientContactInput,
  ClientServiceInput,
  CompanyProfileFieldsFragment,
  ClientBillingQuery,
  ClientContactsQuery,
} from '../../../graphql/graphql';
import { execute } from '../../../api/graphql-client';
import type { ClientDetailsInput, CompanyProfileInput } from '@ordo/shared';

export type CompanyProfile = CompanyProfileFieldsFragment;
export type ClientBilling = NonNullable<ClientBillingQuery['client']>;
export type ClientService = ClientBilling['services'][number];
export type ClientContact = ClientBilling['contacts'][number];
/** A contact of any client, with its client (what a contributor can be linked to). */
export type AnyClientContact = ClientContactsQuery['clientContacts'][number];
export type { AccountingDocumentType, ClientContactInput, ClientDetailsInput, ClientServiceInput, CompanyProfileInput };

graphql(`
  fragment CompanyProfileFields on CompanyProfile {
    name
    contact
    legalForm
    capital
    registration
    siren
    siret
    activityCode
    vatNumber
    vatApplicable
    vatExemptionText
    address
    email
    phone
    website
    logoUrl
    bankName
    accountHolder
    iban
    bic
    paymentTerms
    paymentDays
    paymentMethods
    lateInterest
    otherMentions
    referenceLabel
    quoteValidityDays
  }
`);

const CompanyProfileDocument = graphql(`
  query CompanyProfile {
    companyProfile {
      ...CompanyProfileFields
    }
  }
`);

const DocumentSequencesDocument = graphql(`
  query DocumentSequences($year: Int!) {
    documentSequences(year: $year) {
      type
      year
      nextNumber
      minimum
    }
  }
`);

graphql(`
  fragment ClientServiceFields on ClientService {
    id
    label
    address
    email
    phones
  }
`);

graphql(`
  fragment ClientContactFields on ClientContact {
    id
    serviceId
    firstName
    lastName
    email
    jobTitle
    phones
    archived
  }
`);

graphql(`
  fragment ClientDetailsFields on Client {
    id
    name
    archived
    kind
    firstName
    lastName
    address
    email
    phones
    website
    vatNumber
    siren
    siret
    activityCode
  }
`);

const ClientBillingDocument = graphql(`
  query ClientBilling($id: ID!) {
    client(id: $id) {
      ...ClientDetailsFields
      services {
        ...ClientServiceFields
      }
      contacts {
        ...ClientContactFields
      }
    }
  }
`);

const ClientContactsDocument = graphql(`
  query ClientContacts {
    clientContacts {
      id
      firstName
      lastName
      email
      phones
      archived
      client {
        id
        name
        archived
      }
    }
  }
`);

const UpdateCompanyProfileDocument = graphql(`
  mutation UpdateCompanyProfile($input: CompanyProfilePatch!) {
    updateCompanyProfile(input: $input) {
      ...CompanyProfileFields
    }
  }
`);

const SetCompanyLogoDocument = graphql(`
  mutation SetCompanyLogo($file: File) {
    setCompanyLogo(file: $file) {
      logoUrl
    }
  }
`);

const SetDocumentSequenceDocument = graphql(`
  mutation SetDocumentSequence($type: AccountingDocumentType!, $year: Int!, $nextNumber: Int!) {
    setDocumentSequence(type: $type, year: $year, nextNumber: $nextNumber)
  }
`);

const UpdateClientDetailsDocument = graphql(`
  mutation UpdateClientDetails($id: ID!, $input: ClientDetailsPatch!) {
    updateClientDetails(id: $id, input: $input) {
      ...ClientDetailsFields
    }
  }
`);

const CreateClientServiceDocument = graphql(`
  mutation CreateClientService($clientId: ID!, $input: ClientServiceInput!) {
    createClientService(clientId: $clientId, input: $input) {
      id
    }
  }
`);

const UpdateClientServiceDocument = graphql(`
  mutation UpdateClientService($id: ID!, $input: ClientServicePatch!) {
    updateClientService(id: $id, input: $input) {
      clientId
      ...ClientServiceFields
    }
  }
`);

const DeleteClientServiceDocument = graphql(`
  mutation DeleteClientService($id: ID!) {
    deleteClientService(id: $id)
  }
`);

const CreateClientContactDocument = graphql(`
  mutation CreateClientContact($clientId: ID!, $input: ClientContactInput!) {
    createClientContact(clientId: $clientId, input: $input) {
      id
    }
  }
`);

const UpdateClientContactDocument = graphql(`
  mutation UpdateClientContact($id: ID!, $input: ClientContactPatch!) {
    updateClientContact(id: $id, input: $input) {
      clientId
      ...ClientContactFields
    }
  }
`);

const DeleteClientContactDocument = graphql(`
  mutation DeleteClientContact($id: ID!) {
    deleteClientContact(id: $id)
  }
`);

export { accountingQueryKey };

/** Key of the business profile. */
const companyKey = [...accountingQueryKey, 'company'];

/** Key of the billing of a client (its details, services and contacts), followed by its id. */
const clientBillingKey = [...accountingQueryKey, 'client'];


/**
 * The user's business profile.
 * @returns {UseQueryResult} Query state.
 */
export function useCompanyProfile() {
  return useQuery({
    queryKey: companyKey,
    queryFn: async () => (await execute(CompanyProfileDocument)).companyProfile,
  });
}

/**
 * Numbering of the document types for a year.
 * @param {number} year Year.
 * @returns {UseQueryResult} Query state.
 */
export function useDocumentSequences(year: number) {
  return useQuery({
    queryKey: [...accountingQueryKey, 'sequences', year],
    queryFn: async () => (await execute(DocumentSequencesDocument, { year })).documentSequences,
  });
}

/**
 * Billing details, services and contacts of a client.
 * @param {string} id Client.
 * @returns {UseQueryResult} Query state.
 */
export function useClientBilling(id: string) {
  return useQuery({
    queryKey: [...clientBillingKey, id],
    queryFn: async () => (await execute(ClientBillingDocument, { id })).client,
  });
}

/**
 * Every contact of every client, by client then name (archived clients included): those a contributor can be
 * linked to (professional workspace).
 * @param {boolean} [enabled] Fetched (not in a personal workspace). Optional. Default = true.
 * @returns {UseQueryResult} Query state.
 */
export function useClientContacts(enabled = true) {
  return useQuery({ enabled, queryKey: [...accountingQueryKey, 'contacts'], queryFn: async () => (await execute(ClientContactsDocument)).clientContacts });
}

/**
 * Mutation refreshing the accounting data (documents, statuses, treasury) once done.
 * @param {(variables: TVariables) => Promise<TResult>} mutationFn Request.
 * @returns {UseMutationResult} Mutation state.
 */
export function useAccountingMutation<TVariables, TResult>(mutationFn: (variables: TVariables) => Promise<TResult>) {
  return useInvalidatingMutation(mutationFn, { invalidate: [accountingQueryKey] });
}

/**
 * Business profile and numbering.
 * @returns {object} Mutations.
 */
export function useCompanyMutations() {
  return {
    // Some fields: the profile written from the answer; the documents open reloaded (a draft shows the company as it is).
    update: useInvalidatingMutation(async (input: Partial<CompanyProfileInput>) => (await execute(UpdateCompanyProfileDocument, { input })).updateCompanyProfile, {
      invalidate: [accountingDocumentKey],
      holds: [companyKey],
      written: (queryClient, profile) => queryClient.setQueryData(companyKey, profile),
    }),
    setLogo: useAccountingMutation(async (file: File | null) => (await execute(SetCompanyLogoDocument, { file })).setCompanyLogo),
    setSequence: useAccountingMutation(
      async (variables: { type: AccountingDocumentType; year: number; nextNumber: number }) => (await execute(SetDocumentSequenceDocument, variables)).setDocumentSequence,
    ),
  };
}

/**
 * Client billing details, services and contacts.
 * @returns {object} Mutations.
 */
export function useClientPartyMutations() {
  // A contributor linked to a contact shows its email and phones: the contributors are refreshed too.
  const contactChanged = { invalidate: [accountingQueryKey, tasksQueryKey] };
  return {
    // Some fields of a client, a service or a contact: written from the answer in the billing of the client; the
    // documents open reloaded (a draft shows its client as it is).
    updateDetails: useInvalidatingMutation(async (variables: { id: string; input: Partial<ClientDetailsInput> }) => (await execute(UpdateClientDetailsDocument, variables)).updateClientDetails, {
      invalidate: [accountingDocumentKey],
      holds: [clientBillingKey],
      written: (queryClient, client) => patchQuery<ClientBilling | null>(queryClient, [...clientBillingKey, client.id], (data) => data && { ...data, ...client }),
    }),
    createService: useAccountingMutation(async (variables: { clientId: string; input: ClientServiceInput }) => (await execute(CreateClientServiceDocument, variables)).createClientService),
    updateService: useInvalidatingMutation(async (variables: { id: string; input: Partial<ClientServiceInput> }) => (await execute(UpdateClientServiceDocument, variables)).updateClientService, {
      invalidate: [accountingDocumentKey],
      holds: [clientBillingKey],
      written: (queryClient, service) =>
        patchQuery<ClientBilling | null>(queryClient, [...clientBillingKey, service.clientId], (data) => data && { ...data, services: replacedById(data.services, service) }),
    }),
    deleteService: useAccountingMutation(async (id: string) => (await execute(DeleteClientServiceDocument, { id })).deleteClientService),
    createContact: useAccountingMutation(async (variables: { clientId: string; input: ClientContactInput }) => (await execute(CreateClientContactDocument, variables)).createClientContact),
    // Its name, email or phones: also the contacts of every client and the contributors linked to it.
    updateContact: useInvalidatingMutation(async (variables: { id: string; input: Partial<ClientContactInput> }) => (await execute(UpdateClientContactDocument, variables)).updateClientContact, {
      invalidate: ({ input }) => touchedKeys(input, { serviceId: [accountingDocumentKey], jobTitle: [accountingDocumentKey] }, [accountingDocumentKey, [...accountingQueryKey, 'contacts'], tasksQueryKey]),
      holds: [clientBillingKey],
      written: (queryClient, contact) =>
        patchQuery<ClientBilling | null>(queryClient, [...clientBillingKey, contact.clientId], (data) => data && { ...data, contacts: replacedById(data.contacts, contact) }),
    }),
    deleteContact: useInvalidatingMutation(async (id: string) => (await execute(DeleteClientContactDocument, { id })).deleteClientContact, contactChanged),
  };
}
