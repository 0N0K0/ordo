import { prisma } from '../../db';
import type { Prisma, ProjectCategory } from '../../generated/prisma/client';
import { createLabelService, type LabelRows } from '../core/labels';

/** Writes of the categories of the projects. */
export const PROJECT_CATEGORY_ROWS: LabelRows<ProjectCategory> = {
  insertOne: (data) => prisma.projectCategory.create({ data: data as Prisma.ProjectCategoryUncheckedCreateInput }),
  writeOne: (id, data) => prisma.projectCategory.update({ where: { id }, data }),
  removeById: (id) => prisma.projectCategory.deleteMany({ where: { id } }),
};

/** Categories of the projects; projects simply lose a deleted one. */
export const projectCategories = createLabelService<ProjectCategory>('projectCategory', PROJECT_CATEGORY_ROWS, { notFound: 'Catégorie', conflict: 'Une catégorie porte déjà ce libellé.' });
