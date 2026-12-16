import { dateSchema, formatOptionalDay, markdownSchema, milestoneLabelSchema, parseOptionalDay } from '@ordo/shared';
import { deletingFilterValues } from '../workspaces/saved-filters';
import { z } from 'zod';
import { prisma } from '../../db';
import type { Milestone } from '../../generated/prisma/client';
import { parseInput } from '../../graphql/errors';
import { atPosition, moveInList, nextPositionIn } from '../core/ordering';
import { assertNotArchived, assertActive, assertParentsActive, findActive } from '../core/archive';
import { deleteOrNotFound } from '../core/lookup';
import { checkedPatch } from '../core/patch';
import { automated } from './task-automation-engine';

/**
 * Loads a milestone that can be changed: neither it nor its project is archived (BAD_USER_INPUT « Élément archivé… »).
 * @param {string} id Milestone id.
 * @returns {Promise<Milestone>} Milestone.
 */
async function findEditableMilestone(id: string): Promise<Milestone> {
  const milestone = await findActive(prisma.milestone, id, 'Jalon');
  await assertNotArchived('project', milestone.projectId);
  return milestone;
}

const fieldsSchema = z.object({
  label: milestoneLabelSchema.optional(),
  description: markdownSchema.optional(),
  dueDate: dateSchema.optional(),
});

/**
 * Creates a milestone at the end of its project's list.
 * @param {object} input Milestone input.
 * @param {string} input.projectId Project.
 * @param {string} input.label Label.
 * @param {string | null} [input.description] Markdown description. Optional.
 * @param {string | null} [input.dueDate] Due date, YYYY-MM-DD. Optional.
 * @returns {Promise<Milestone>} Created milestone.
 */
export async function createMilestone(input: { projectId: string; label: string; description?: string | null; dueDate?: string | null }): Promise<Milestone> {
  await assertActive(prisma.project, input.projectId, 'Projet', { field: 'projectId' });
  const fields = parseInput(fieldsSchema.required({ label: true }), {
    label: input.label,
    description: input.description ?? null,
    dueDate: input.dueDate ?? null,
  });
  const position = await nextPositionIn('milestone', { projectId: input.projectId });
  return prisma.milestone.create({
    data: {
      projectId: input.projectId,
      label: fields.label,
      description: fields.description,
      dueDate: parseOptionalDay(fields.dueDate),
      position,
    },
  });
}

/**
 * Updates a milestone; undefined leaves a field unchanged, null clears it.
 * @param {string} id Milestone id.
 * @param {object} input Changes.
 * @param {string | null} [input.label] New label. Optional.
 * @param {string | null} [input.description] New description. Optional.
 * @param {string | null} [input.dueDate] New due date. Optional.
 * @returns {Promise<Milestone>} Updated milestone.
 */
export const updateMilestone = automated(async function updateMilestone(id: string, input: { label?: string | null; description?: string | null; dueDate?: string | null }): Promise<Milestone> {
  const milestone = await findEditableMilestone(id);
  // Checked as a whole milestone; only the fields given written.
  const { given } = checkedPatch(
    fieldsSchema.required({ label: true }),
    { label: milestone.label, description: milestone.description, dueDate: formatOptionalDay(milestone.dueDate) },
    { label: input.label ?? undefined, description: input.description, dueDate: input.dueDate },
  );
  return prisma.milestone.update({
    where: { id },
    data: { label: given.label, description: given.description, dueDate: given.dueDate === undefined ? undefined : parseOptionalDay(given.dueDate) },
  });
});

/**
 * Deletes a milestone, even archived; its tasks simply lose it. Refused for a milestone of an archived project (read
 * only with it).
 * @param {string} id Milestone id.
 * @returns {Promise<void>}
 */
export const deleteMilestone = automated(async function deleteMilestone(id: string): Promise<void> {
  await assertParentsActive(prisma.milestone, [id], 'project');
  await deletingFilterValues([id], () => deleteOrNotFound(prisma.milestone.deleteMany({ where: { id } }), 'Jalon'));
});

/**
 * Moves a milestone in its project's list.
 * @param {string} id Milestone id.
 * @param {number} index Target index.
 * @returns {Promise<void>}
 */
export async function moveMilestone(id: string, index: number): Promise<void> {
  const milestone = await findEditableMilestone(id);
  await moveInList('milestone', (item, position) => prisma.milestone.update(atPosition(item, position)), id, index, { projectId: milestone.projectId });
}

/**
 * Creates a milestone at the end of its project's list, with a label already cut to the rule of the milestones (the
 * title of a GitHub milestone): neither the project nor the label is checked again.
 * @param {string} projectId Project.
 * @param {string} label Label.
 * @returns {Promise<string>} Milestone id.
 */
export async function addMilestoneOfGithub(projectId: string, label: string): Promise<string> {
  const position = await nextPositionIn('milestone', { projectId });
  const { id } = await prisma.milestone.create({ data: { projectId, label, position }, select: { id: true } });
  return id;
}
