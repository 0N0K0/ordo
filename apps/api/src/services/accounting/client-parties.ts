import { clientContactSchema, clientDetailsSchema, clientServiceSchema, type ClientContactInput, type ClientDetailsInput, type ClientServiceInput } from '@ordo/shared';
import { prisma } from '../../db';
import { nextPositionIn } from '../core/ordering';
import { Prisma, type Client, type ClientContact, type ClientService } from '../../generated/prisma/client';
import { fieldError, parseInput } from '../../graphql/errors';
import { deleteOrNotFound, findOrNotFound } from '../core/lookup';
import { assertActive, assertNotArchived, findActive } from '../core/archive';
import { checkedPatch, givenColumns } from '../core/patch';

/**
 * Changes some billing details of a client (`undefined`: unchanged; kind, address, identifiers, contact information),
 * checked as the whole details; not an archived client. Only the columns of the fields given written (its kind with
 * the names or identifiers it takes away: an individual has no company identifiers, a company no first and last name).
 * @param {string} id Client id.
 * @param {Partial<ClientDetailsInput>} changes Fields given.
 * @returns {Promise<Client>} Client.
 */
export async function updateClientDetails(id: string, changes: Partial<ClientDetailsInput>): Promise<Client> {
  const client = await findActive(prisma.client, id, 'Client');
  const stored = {
    kind: client.kind,
    firstName: client.firstName,
    lastName: client.lastName,
    address: client.address as ClientDetailsInput['address'],
    email: client.email,
    phones: client.phones as ClientDetailsInput['phones'],
    website: client.website,
    vatNumber: client.vatNumber,
    siren: client.siren,
    siret: client.siret,
    activityCode: client.activityCode,
  };
  const { values } = checkedPatch(clientDetailsSchema, stored, changes);
  const individual = values.kind === 'INDIVIDUAL';
  // An individual has no company identifiers.
  const cleared = individual ? { vatNumber: null, siren: null, siret: null, activityCode: null } : { firstName: null, lastName: null };
  return prisma.client.update({
    where: { id },
    data: { ...givenColumns({ ...values, address: values.address ?? Prisma.DbNull, ...cleared }, changes), ...(changes.kind !== undefined && cleared) },
  });
}

/**
 * Checks that a service belongs to a client (BAD_USER_INPUT under `serviceId`). Nothing is checked when no service is given.
 * @param {string | null} serviceId Service.
 * @param {string} clientId Client.
 * @returns {Promise<void>}
 */
export async function assertService(serviceId: string | null, clientId: string): Promise<void> {
  if (!serviceId) return;
  const service = await prisma.clientService.findUnique({ where: { id: serviceId }, select: { clientId: true } });
  // eslint-disable-next-line no-restricted-syntax -- assertService itself.
  if (service?.clientId !== clientId) throw fieldError('serviceId', 'Ce service n’appartient pas au client.');
}

/**
 * Adds a service to a client (not an archived one).
 * @param {string} clientId Client.
 * @param {ClientServiceInput} input Service.
 * @returns {Promise<ClientService>} Service.
 */
export async function createClientService(clientId: string, input: ClientServiceInput): Promise<ClientService> {
  await assertActive(prisma.client, clientId, 'Client');
  const data = parseInput(clientServiceSchema, input);
  const position = await nextPositionIn('clientService', { clientId });
  return prisma.clientService.create({
    data: { ...data, address: data.address ?? Prisma.DbNull, clientId, position },
  });
}

/**
 * Changes some fields of a service (`undefined`: unchanged), checked as the whole service; not one of an archived
 * client. Only the columns of the fields given written.
 * @param {string} id Service id.
 * @param {Partial<ClientServiceInput>} changes Fields given.
 * @returns {Promise<ClientService>} Service.
 */
export async function updateClientService(id: string, changes: Partial<ClientServiceInput>): Promise<ClientService> {
  const service = await findOrNotFound(prisma.clientService, id, 'Service');
  await assertNotArchived('client', service.clientId);
  const stored = { label: service.label, address: service.address as ClientServiceInput['address'], email: service.email, phones: service.phones as ClientServiceInput['phones'] };
  const { values } = checkedPatch(clientServiceSchema, stored, changes);
  return prisma.clientService.update({ where: { id }, data: givenColumns({ ...values, address: values.address ?? Prisma.DbNull }, changes) });
}

/**
 * Deletes a service (not one of an archived client; its contacts stay, attached to the client).
 * @param {string} id Service id.
 * @returns {Promise<void>}
 */
export async function deleteClientService(id: string): Promise<void> {
  await assertNotArchived('client', (await findOrNotFound(prisma.clientService, id, 'Service')).clientId);
  await deleteOrNotFound(prisma.clientService, id, 'Service');
}

/**
 * Adds a contact to a client (not an archived one; possibly in one of its services).
 * @param {string} clientId Client.
 * @param {ClientContactInput} input Contact.
 * @returns {Promise<ClientContact>} Contact.
 */
export async function createClientContact(clientId: string, input: ClientContactInput): Promise<ClientContact> {
  await assertActive(prisma.client, clientId, 'Client');
  const data = parseInput(clientContactSchema, input);
  await assertService(data.serviceId, clientId);
  return prisma.clientContact.create({ data: { ...data, clientId } });
}

/**
 * Changes some fields of a contact (`undefined`: unchanged), checked as the whole contact; not an archived one, nor
 * one of an archived client; its service checked only when given. Only the columns of the fields given written.
 * @param {string} id Contact id.
 * @param {Partial<ClientContactInput>} changes Fields given.
 * @returns {Promise<ClientContact>} Contact.
 */
export async function updateClientContact(id: string, changes: Partial<ClientContactInput>): Promise<ClientContact> {
  const contact = await findActive(prisma.clientContact, id, 'Contact');
  await assertNotArchived('client', contact.clientId);
  const stored = {
    serviceId: contact.serviceId,
    firstName: contact.firstName,
    lastName: contact.lastName,
    email: contact.email,
    jobTitle: contact.jobTitle,
    phones: contact.phones as ClientContactInput['phones'],
  };
  const { values, given } = checkedPatch(clientContactSchema, stored, changes);
  if (given.serviceId !== undefined) await assertService(values.serviceId, contact.clientId);
  return prisma.clientContact.update({ where: { id }, data: given });
}

/**
 * Deletes a contact, even an archived one, but not one of an archived client.
 * @param {string} id Contact id.
 * @returns {Promise<void>}
 */
export async function deleteClientContact(id: string): Promise<void> {
  await assertNotArchived('client', (await findOrNotFound(prisma.clientContact, id, 'Contact')).clientId);
  await deleteOrNotFound(prisma.clientContact, id, 'Contact');
}
