import { prisma } from '../../db';
import type { Prisma, ProjectStatus } from '../../generated/prisma/client';
import { createLabelService, type LabelRows } from '../core/labels';

/** Writes of the statuses of the projects. */
export const PROJECT_STATUS_ROWS: LabelRows<ProjectStatus> = {
  insertOne: (data) => prisma.projectStatus.create({ data: data as Prisma.ProjectStatusUncheckedCreateInput }),
  writeOne: (id, data) => prisma.projectStatus.update({ where: { id }, data }),
  removeById: (id) => prisma.projectStatus.deleteMany({ where: { id } }),
};

/** Statuses of the projects; a project of a deleted status is left without one. */
export const projectStatuses = createLabelService<ProjectStatus>('projectStatus', PROJECT_STATUS_ROWS, { notFound: 'Statut', conflict: 'Un statut porte déjà ce libellé.' });
