import { TASK_STATUS_CATEGORIES } from '@ordo/shared';
import { forgetFilterValues } from '../workspaces/saved-filters';
import { z } from 'zod';
import { prisma } from '../../db';
import type { Prisma, TaskPriority, TaskStatus, TaskType } from '../../generated/prisma/client';
import { createLabelService, type LabelRows, type LabelService } from '../core/labels';
import { automated } from './task-automation-engine';

/**
 * Label service of the tasks whose change or deletion goes through the rules of the tasks (a value deleted that its
 * tasks lose).
 * @param {S} service Label service.
 * @returns {S} Same service, its update and deletion applying the rules.
 */
function automatedLabels<S extends LabelService<{ id: string }>>(service: S): S {
  return { ...service, update: automated(service.update), remove: automated(service.remove) };
}

/** Writes of the statuses of the tasks. */
export const TASK_STATUS_ROWS: LabelRows<TaskStatus> = {
  insertOne: (data) => prisma.taskStatus.create({ data: data as Prisma.TaskStatusUncheckedCreateInput }),
  writeOne: (id, data) => prisma.taskStatus.update({ where: { id }, data }),
  removeById: (id) => prisma.taskStatus.deleteMany({ where: { id } }),
  forget: (ids) => forgetFilterValues(ids),
};

/** Writes of the priorities of the tasks. */
export const TASK_PRIORITY_ROWS: LabelRows<TaskPriority> = {
  insertOne: (data) => prisma.taskPriority.create({ data: data as Prisma.TaskPriorityUncheckedCreateInput }),
  writeOne: (id, data) => prisma.taskPriority.update({ where: { id }, data }),
  removeById: (id) => prisma.taskPriority.deleteMany({ where: { id } }),
  forget: (ids) => forgetFilterValues(ids),
};

/** Writes of the types of the tasks. */
export const TASK_TYPE_ROWS: LabelRows<TaskType> = {
  insertOne: (data) => prisma.taskType.create({ data: data as Prisma.TaskTypeUncheckedCreateInput }),
  writeOne: (id, data) => prisma.taskType.update({ where: { id }, data }),
  removeById: (id) => prisma.taskType.deleteMany({ where: { id } }),
  forget: (ids) => forgetFilterValues(ids),
};

/**
 * Statuses of the tasks, with their category (a classification: it neither closes nor reopens their tasks; the rules of
 * the workspace may).
 */
export const taskStatuses = automatedLabels(
  createLabelService<TaskStatus>(
    'taskStatus',
    TASK_STATUS_ROWS,
    { notFound: 'Statut', conflict: 'Un statut porte déjà ce libellé.' },
    { extraSchema: z.object({ category: z.enum(TASK_STATUS_CATEGORIES).optional() }) },
  ),
);

export const taskPriorities = automatedLabels(createLabelService('taskPriority', TASK_PRIORITY_ROWS, { notFound: 'Priorité', conflict: 'Une priorité porte déjà ce libellé.' }));

export const taskTypes = automatedLabels(createLabelService('taskType', TASK_TYPE_ROWS, { notFound: 'Type', conflict: 'Un type porte déjà ce libellé.' }));
