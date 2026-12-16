import { CLIENT_WITH_DOCUMENTS, clientDetailsSchema, freeLabel, personNameSchema, optionalColorSchema, type ClientDetailsInput } from '@ordo/shared';
import { deletingFilterValues } from '../workspaces/saved-filters';
import { z } from 'zod';
import { prisma } from '../../db';
import { Prisma, type Client } from '../../generated/prisma/client';
import { clientError, parseInput, rethrowUnique } from '../../graphql/errors';
import { archivedAlong, isArchivedAs, findActive } from '../core/archive';
import { checkedPatch, givenColumns } from '../core/patch';
import { contactsArchivedAlongClient } from '../accounting/client-parties';
import { contributorsArchivedAlongClient, contributorsLeavingClient } from '../people/contributors';
import { deleteOrphanIcons, resolveIconUpdate, storeIcon } from '../core/icons';
import { atPosition, BY_POSITION, moveInList, nextPositionIn } from '../core/ordering';
import { requirePro } from '../workspaces/current-workspace';
import { findOrNotFound } from '../core/lookup';
import { PROJECT_TAKEN, projectLosses, projectRowIds, releaseProjects, type ProjectLosses } from './projects';
import { automated } from '../tasks/task-automation-engine';

/**
 * Loads a client or throws NOT_FOUND.
 * @param {string} id Client id.
 * @returns {Promise<Client>} Client.
 */
function findClient(id: string): Promise<Client> {
  return findOrNotFound(prisma.client, id, 'Client');
}

/**
 * Creates a client at the end of the list.
 * @param {object} input Client input.
 * @param {string} input.name Name.
 * @param {string | null} [input.color] Hex color. Optional.
 * @param {File | null} [input.icon] Icon file. Optional.
 * @returns {Promise<Client>} Created client.
 */
export async function createClient(input: { name: string; color?: string | null; icon?: File | null }): Promise<Client> {
  requirePro('clients');
  const { name, color } = parseInput(z.object({ name: personNameSchema, color: optionalColorSchema.optional() }), {
    name: input.name,
    color: input.color ?? null,
  });
  const iconId = input.icon ? await storeIcon(input.icon) : null;
  return prisma.client.create({ data: { name, color, iconId, position: await nextPositionIn('client') } });
}

/**
 * Updates the name and/or icon of a client (not an archived one: restore it first).
 * @param {string} id Client id.
 * @param {object} input Changes.
 * @param {string | null} [input.name] New name. Optional.
 * @param {string | null} [input.color] New color, null clears it. Optional.
 * @param {File | null} [input.icon] New icon file. Optional.
 * @param {boolean | null} [input.removeIcon] Removes the current icon. Optional.
 * @returns {Promise<Client>} Updated client.
 */
export async function updateClient(id: string, input: { name?: string | null; color?: string | null; icon?: File | null; removeIcon?: boolean | null }): Promise<Client> {
  const client = await findActive(prisma.client, id, 'Client');
  const { name, color } = parseInput(z.object({ name: personNameSchema.optional(), color: optionalColorSchema.optional() }), { name: input.name ?? undefined, color: input.color });
  const iconId = await resolveIconUpdate(client.iconId, input);

  const updated = await prisma.client.update({ where: { id }, data: { name, color, iconId } });
  if (iconId !== undefined) await deleteOrphanIcons([client.iconId]);
  return updated;
}

/**
 * Adds or removes a client from the favorites; refused when it is archived.
 * @param {string} id Client id.
 * @param {boolean} favorite Favorite flag.
 * @returns {Promise<Client>} Updated client.
 */
export async function setClientFavorite(id: string, favorite: boolean): Promise<Client> {
  // Archived: read only, its favourite too.
  await findActive(prisma.client, id, 'Client');
  return prisma.client.update({ where: { id }, data: { favorite } });
}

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
 * Writes archiving along with a client (`archivedByCascade`) its active projects, its active contacts and the active
 * contributors linked to them, or restoring those archived along with it (not those archived on their own).
 * @param {string} id Client.
 * @param {boolean} archived Archives (else restores).
 * @param {Date} now Date of the archive.
 * @returns {Prisma.PrismaPromise<unknown>[]} Writes.
 */
function alongClient(id: string, archived: boolean, now: Date): Prisma.PrismaPromise<unknown>[] {
  const along = archivedAlong(archived, now);
  // Its contacts and their contributors written by their own services.
  return [prisma.project.updateMany({ where: { clientId: id, ...along.where }, data: along.data }), contactsArchivedAlongClient(id, along), contributorsArchivedAlongClient(id, along)];
}

/**
 * Archives or restores a client, along with its projects, its contacts and the contributors linked to them (those
 * archived with it when restoring). The contributors linked to a contact have no birthday: no routine occurrence is
 * lost.
 * @param {string} id Client id.
 * @param {boolean} archived Target state.
 * @returns {Promise<Client>} Updated client.
 */
export async function setClientArchived(id: string, archived: boolean): Promise<Client> {
  const client = await findClient(id);
  if (isArchivedAs(client, archived)) return client;
  const now = new Date();
  const [updated] = await prisma.$transaction([prisma.client.update({ where: { id }, data: { archivedAt: archived ? now : null } }), ...alongClient(id, archived, now)]);
  return updated;
}

/**
 * Deletes a client; its projects are either deleted (their tasks, their time and their alarms outlive them, `releaseProjects`) or moved to "no
 * client" (a root project whose label a root project without client has is numbered: « Site (2) »). A client with accounting documents is refused (`CLIENT_WITH_DOCUMENTS`), nothing changed: it is archived.
 * @param {string} id Client id.
 * @param {boolean} deleteProjects Whether to delete the projects too.
 * @returns {Promise<void>}
 */
export const deleteClient = automated(async function deleteClient(id: string, deleteProjects: boolean): Promise<void> {
  const client = await findClient(id);
  // Its documents keep it (their buyer, their numbers): refused before anything changes.
  if (await prisma.accountingDocument.count({ where: { clientId: id } })) throw clientError('BAD_USER_INPUT', CLIENT_WITH_DOCUMENTS);
  const projects = await prisma.project.findMany({
    where: { clientId: id },
    orderBy: BY_POSITION,
    select: { id: true, iconId: true, parentId: true, label: true },
  });

  // The contributors of its contacts archived along with it stay archived, on their own.
  const contributorsAlone = contributorsLeavingClient(id);
  if (deleteProjects) {
    // Their tasks are not deleted: they leave the projects.
    await releaseProjects(projects.map((project) => project.id));
    await deletingFilterValues(
      async () => [id, ...(await projectRowIds(projects.map((project) => project.id)))],
      () => prisma.$transaction([contributorsAlone, prisma.project.deleteMany({ where: { clientId: id } }), prisma.client.delete({ where: { id } })]),
    );
    await deleteOrphanIcons([client.iconId, ...projects.map((project) => project.iconId)]);
    return;
  }

  // Detached trees keep their structure; root projects go to the end of the "no client" list, a label already taken
  // there numbered (the first free « (2) », « (3) »…: a label is unique among siblings).
  const start = await nextPositionIn('project', { clientId: null, parentId: null });
  const roots = projects.filter((project) => project.parentId === null);
  const clientless = new Set((await prisma.project.findMany({ where: { clientId: null, parentId: null }, select: { label: true } })).map((project) => project.label));
  // Taken: the labels there, and those of its roots that keep theirs.
  const taken = new Set([...clientless, ...roots.filter((project) => !clientless.has(project.label)).map((project) => project.label)]);
  const labels = roots.map((project) => {
    if (!clientless.has(project.label)) return project.label;
    const label = freeLabel(project.label, taken);
    taken.add(label);
    return label;
  });
  await deletingFilterValues([id], () =>
    prisma.$transaction([
      contributorsAlone,
      // The numbered ones first: then they leave their client without meeting a root of the same label.
      ...roots.flatMap((project, index) => (labels[index] === project.label ? [] : [prisma.project.update({ where: { id: project.id }, data: { label: labels[index] } })])),
      prisma.project.updateMany({ where: { clientId: id }, data: { clientId: null, archivedByCascade: false } }),
      ...roots.map((project, index) => prisma.project.update(atPosition(project.id, start + index))),
      prisma.client.delete({ where: { id } }),
    ]),
  ).catch((error: unknown) => rethrowUnique(error, PROJECT_TAKEN));
  await deleteOrphanIcons([client.iconId]);
});

/**
 * What the deletion of a client with its projects takes with them and what leaves them (`projectLosses`).
 * @param {string} id Client id.
 * @returns {Promise<ProjectLosses>} Numbers.
 */
export async function clientProjectsLosses(id: string): Promise<ProjectLosses> {
  await findClient(id);
  // Sub-projects carry the client of their tree.
  const projects = await prisma.project.findMany({ where: { clientId: id }, select: { id: true } });
  return projectLosses(projects.map((project) => project.id));
}

/**
 * Moves a client to a new index among the active clients.
 * @param {string} id Client id.
 * @param {number} index Target index.
 * @returns {Promise<void>}
 */
export async function moveClient(id: string, index: number): Promise<void> {
  await findClient(id);
  await moveInList('client', (item, position) => prisma.client.update(atPosition(item, position)), id, index, { archivedAt: null });
}
