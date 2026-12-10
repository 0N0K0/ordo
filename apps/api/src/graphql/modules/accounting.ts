import { done } from '../errors';
import { ACCOUNTING_DOCUMENT_TYPES, CLIENT_KINDS } from '@ordo/shared';
import { prisma } from '../../db';
import * as parties from '../../services/accounting/client-parties';
import { updateClientDetails } from '../../services/projects/clients';
import * as company from '../../services/accounting/company';
import { BY_POSITION } from '../../services/core/ordering';
import { builder, type InputFields } from '../builder';
import { currentWorkspaceId } from '../../workspace-context';
import { reloaded } from '../reload';
import { unchecked } from '../unchecked';
import { patchOf } from '../patch-input';
import { attachmentUrl } from '../../services/core/attachments';

export const AccountingDocumentTypeEnum = builder.enumType('AccountingDocumentType', { values: ACCOUNTING_DOCUMENT_TYPES });

const ClientKindEnum = builder.enumType('ClientKind', {
  values: CLIENT_KINDS,
});

builder.prismaObjectFields('Client', (t) => ({
  kind: t.field({ type: ClientKindEnum, resolve: (client) => client.kind }),
  firstName: t.exposeString('firstName', { nullable: true }),
  lastName: t.exposeString('lastName', { nullable: true }),
  address: t.field({
    type: 'JSON',
    nullable: true,
    description: 'Postal address { lines, postalCode, city, region, country }.',
    resolve: (client) => client.address,
  }),
  email: t.exposeString('email', { nullable: true }),
  phones: t.field({
    type: 'JSON',
    description: '[{ label, number }]',
    resolve: (client) => client.phones,
  }),
  website: t.exposeString('website', { nullable: true }),
  vatNumber: t.exposeString('vatNumber', { nullable: true }),
  siren: t.exposeString('siren', { nullable: true }),
  siret: t.exposeString('siret', { nullable: true }),
  activityCode: t.exposeString('activityCode', { nullable: true }),
  services: t.relation('services', {
    query: { orderBy: BY_POSITION },
  }),
  contacts: t.relation('contacts', {
    query: { orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }] },
  }),
}));

builder.prismaObject('ClientService', {
  fields: (t) => ({
    id: t.exposeID('id'),
    clientId: t.exposeID('clientId'),
    label: t.exposeString('label'),
    address: t.field({
      type: 'JSON',
      nullable: true,
      resolve: (service) => service.address,
    }),
    email: t.exposeString('email', { nullable: true }),
    phones: t.field({ type: 'JSON', resolve: (service) => service.phones }),
  }),
});

builder.prismaObject('ClientContact', {
  fields: (t) => ({
    id: t.exposeID('id'),
    clientId: t.exposeID('clientId'),
    serviceId: t.exposeID('serviceId', { nullable: true }),
    firstName: t.exposeString('firstName'),
    lastName: t.exposeString('lastName'),
    email: t.exposeString('email', { nullable: true }),
    jobTitle: t.exposeString('jobTitle', { nullable: true }),
    phones: t.field({ type: 'JSON', resolve: (contact) => contact.phones }),
    client: t.relation('client'),
  }),
});

builder.prismaObject('CompanyProfile', {
  fields: (t) => ({
    name: t.exposeString('name'),
    contact: t.exposeString('contact', { nullable: true }),
    legalForm: t.exposeString('legalForm', { nullable: true }),
    capital: t.exposeString('capital', { nullable: true }),
    registration: t.exposeString('registration', { nullable: true }),
    siren: t.exposeString('siren', { nullable: true }),
    siret: t.exposeString('siret', { nullable: true }),
    activityCode: t.exposeString('activityCode', { nullable: true }),
    vatNumber: t.exposeString('vatNumber', { nullable: true }),
    vatApplicable: t.exposeBoolean('vatApplicable'),
    vatExemptionText: t.exposeString('vatExemptionText'),
    address: t.field({
      type: 'JSON',
      nullable: true,
      resolve: (profile) => profile.address,
    }),
    email: t.exposeString('email', { nullable: true }),
    phone: t.exposeString('phone', { nullable: true }),
    website: t.exposeString('website', { nullable: true }),
    logoUrl: t.string({
      nullable: true,
      select: { logoId: true },
      resolve: (profile) => (profile.logoId ? attachmentUrl({ id: profile.logoId, filename: 'logo' }) : null),
    }),
    bankName: t.exposeString('bankName', { nullable: true }),
    accountHolder: t.exposeString('accountHolder', { nullable: true }),
    iban: t.exposeString('iban', { nullable: true }),
    bic: t.exposeString('bic', { nullable: true }),
    paymentTerms: t.exposeString('paymentTerms'),
    paymentDays: t.exposeInt('paymentDays'),
    paymentMethods: t.exposeString('paymentMethods'),
    lateInterest: t.exposeString('lateInterest'),
    otherMentions: t.exposeString('otherMentions'),
    referenceLabel: t.exposeString('referenceLabel'),
    quoteValidityDays: t.exposeInt('quoteValidityDays'),
  }),
});

const DocumentSequence = builder.objectRef<company.SequenceInfo>('DocumentSequence').implement({
  fields: (t) => ({
    type: t.field({
      type: AccountingDocumentTypeEnum,
      resolve: (sequence) => sequence.type,
    }),
    year: t.exposeInt('year'),
    nextNumber: t.exposeInt('nextNumber'),
    minimum: t.exposeInt('minimum', {
      description: 'Lowest allowed next number.',
    }),
  }),
});

const ClientDetailsPatch = builder.inputType('ClientDetailsPatch', {
  description: 'Changes of the billing details of a client (omitted fields unchanged).',
  fields: (t) => ({
    kind: t.field({ type: ClientKindEnum }),
    firstName: t.string(),
    lastName: t.string(),
    address: t.field({ type: 'JSON' }),
    email: t.string(),
    phones: t.field({ type: 'JSON' }),
    website: t.string(),
    vatNumber: t.string(),
    siren: t.string(),
    siret: t.string(),
    activityCode: t.string(),
  }),
});

/**
 * Fields of a service of a client: required for a new one (`required`), or every field optional for a change of some
 * of them (omitted: unchanged).
 * @param {InputFields} t Field builder.
 * @param {R} required Whether the fields are required.
 * @returns {object} Fields.
 */
const clientServiceFields = <R extends boolean>(t: InputFields, required: R) => ({
  label: t.string({ required }),
  address: t.field({ type: 'JSON' }),
  email: t.string({ required }),
  phones: t.field({ type: 'JSON', required }),
});

const ClientServiceInput = builder.inputType('ClientServiceInput', { fields: (t) => clientServiceFields(t, true) });

const ClientServicePatch = builder.inputType('ClientServicePatch', {
  description: 'Changes of a service of a client (omitted fields unchanged; a null address: none).',
  fields: (t) => clientServiceFields(t, false),
});

/**
 * Fields of a contact of a client: required for a new one (`required`), or every field optional for a change of some
 * of them (omitted: unchanged).
 * @param {InputFields} t Field builder.
 * @param {R} required Whether the fields are required.
 * @returns {object} Fields.
 */
const clientContactFields = <R extends boolean>(t: InputFields, required: R) => ({
  serviceId: t.id(),
  firstName: t.string({ required }),
  lastName: t.string({ required }),
  email: t.string({ required }),
  jobTitle: t.string({ required }),
  phones: t.field({ type: 'JSON', required }),
});

const ClientContactInput = builder.inputType('ClientContactInput', { fields: (t) => clientContactFields(t, true) });

const ClientContactPatch = builder.inputType('ClientContactPatch', {
  description: 'Changes of a contact of a client (omitted fields unchanged; a null service: none).',
  fields: (t) => clientContactFields(t, false),
});

const CompanyProfilePatch = builder.inputType('CompanyProfilePatch', {
  description: 'Changes of the business profile (omitted fields unchanged).',
  fields: (t) => ({
    name: t.string(),
    contact: t.string(),
    legalForm: t.string(),
    capital: t.string(),
    registration: t.string(),
    siren: t.string(),
    siret: t.string(),
    activityCode: t.string(),
    vatNumber: t.string(),
    vatApplicable: t.boolean(),
    vatExemptionText: t.string(),
    address: t.field({ type: 'JSON' }),
    email: t.string(),
    phone: t.string(),
    website: t.string(),
    bankName: t.string(),
    accountHolder: t.string(),
    iban: t.string(),
    bic: t.string(),
    paymentTerms: t.string(),
    paymentDays: t.int(),
    paymentMethods: t.string(),
    lateInterest: t.string(),
    otherMentions: t.string(),
    referenceLabel: t.string(),
    quoteValidityDays: t.int(),
  }),
});

builder.queryFields((t) => ({
  clientContacts: t.prismaField({
    type: ['ClientContact'],
    description: 'Every contact of every client (archived clients included), by client then name: those a contributor can be linked to.',
    resolve: (query) => prisma.clientContact.findMany({ ...query, orderBy: [{ client: { name: 'asc' } }, { lastName: 'asc' }, { firstName: 'asc' }] }),
  }),
  client: t.prismaField({
    type: 'Client',
    nullable: true,
    args: { id: t.arg.id({ required: true }) },
    resolve: (query, _root, { id }) => prisma.client.findUnique({ ...query, where: { id } }),
  }),
  companyProfile: t.prismaField({
    type: 'CompanyProfile',
    resolve: async (query) => {
      await company.getCompanyProfile();
      return prisma.companyProfile.findUniqueOrThrow({
        ...query,
        where: { workspaceId: currentWorkspaceId() },
      });
    },
  }),
  documentSequences: t.field({
    type: [DocumentSequence],
    args: { year: t.arg.int({ required: true }) },
    resolve: (_root, { year }) => company.documentSequences(year),
  }),
}));

builder.mutationFields((t) => ({
  updateCompanyProfile: t.prismaField({
    type: 'CompanyProfile',
    description: 'Changes some fields of the business profile, checked as the whole profile; gives it back as saved.',
    args: { input: t.arg({ type: CompanyProfilePatch, required: true }) },
    resolve: async (query, _root, { input }) => {
      await company.updateCompanyProfile(unchecked(patchOf(input, ['contact', 'legalForm', 'capital', 'registration', 'siren', 'siret', 'activityCode', 'vatNumber', 'address', 'email', 'phone', 'website', 'bankName', 'accountHolder', 'iban', 'bic'])));
      return prisma.companyProfile.findUniqueOrThrow({
        ...query,
        where: { workspaceId: currentWorkspaceId() },
      });
    },
  }),
  setCompanyLogo: t.prismaField({
    type: 'CompanyProfile',
    description: 'Sets (PNG or JPEG) or removes (null) the logo.',
    args: { file: t.arg({ type: 'File' }) },
    resolve: async (query, _root, { file }) => {
      await company.setCompanyLogo(file ?? null);
      return prisma.companyProfile.findUniqueOrThrow({
        ...query,
        where: { workspaceId: currentWorkspaceId() },
      });
    },
  }),
  setDocumentSequence: t.boolean({
    description: 'Sets the number the next final document of a type gets in a year.',
    args: {
      type: t.arg({ type: AccountingDocumentTypeEnum, required: true }),
      year: t.arg.int({ required: true }),
      nextNumber: t.arg.int({ required: true }),
    },
    resolve: (_root, { type, year, nextNumber }) => done(company.setSequenceStart(type, year, nextNumber)),
  }),
  updateClientDetails: t.prismaField({
    type: 'Client',
    description: 'Changes some billing details of a client, checked as the whole details; gives the client back as saved.',
    args: {
      id: t.arg.id({ required: true }),
      input: t.arg({ type: ClientDetailsPatch, required: true }),
    },
    resolve: (query, _root, { id, input }) =>
      reloaded(prisma.client, query, updateClientDetails(id, unchecked(patchOf(input, ['firstName', 'lastName', 'address', 'email', 'website', 'vatNumber', 'siren', 'siret', 'activityCode'])))),
  }),
  createClientService: t.prismaField({
    type: 'ClientService',
    args: {
      clientId: t.arg.id({ required: true }),
      input: t.arg({ type: ClientServiceInput, required: true }),
    },
    resolve: async (query, _root, { clientId, input }) =>
      reloaded(prisma.clientService, query, parties.createClientService(clientId, {
        ...input,
        address: unchecked(input.address ?? null),
        phones: unchecked(input.phones),
      })),
  }),
  updateClientService: t.prismaField({
    type: 'ClientService',
    description: 'Changes some fields of a service, checked as the whole service; gives it back as saved.',
    args: {
      id: t.arg.id({ required: true }),
      input: t.arg({ type: ClientServicePatch, required: true }),
    },
    resolve: (query, _root, { id, input }) => reloaded(prisma.clientService, query, parties.updateClientService(id, unchecked(patchOf(input, ['address', 'email'])))),
  }),
  deleteClientService: t.boolean({
    args: { id: t.arg.id({ required: true }) },
    resolve: (_root, { id }) => done(parties.deleteClientService(id)),
  }),
  createClientContact: t.prismaField({
    type: 'ClientContact',
    args: {
      clientId: t.arg.id({ required: true }),
      input: t.arg({ type: ClientContactInput, required: true }),
    },
    resolve: async (query, _root, { clientId, input }) =>
      reloaded(prisma.clientContact, query, parties.createClientContact(clientId, {
        ...input,
        serviceId: input.serviceId ?? null,
        phones: unchecked(input.phones),
      })),
  }),
  updateClientContact: t.prismaField({
    type: 'ClientContact',
    description: 'Changes some fields of a contact, checked as the whole contact; gives it back as saved.',
    args: {
      id: t.arg.id({ required: true }),
      input: t.arg({ type: ClientContactPatch, required: true }),
    },
    resolve: (query, _root, { id, input }) => reloaded(prisma.clientContact, query, parties.updateClientContact(id, unchecked(patchOf(input, ['serviceId', 'email', 'jobTitle'])))),
  }),
  deleteClientContact: t.boolean({
    args: { id: t.arg.id({ required: true }) },
    resolve: (_root, { id }) => done(parties.deleteClientContact(id)),
  }),
}));
