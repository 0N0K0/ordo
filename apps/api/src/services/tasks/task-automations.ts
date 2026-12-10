import { taskAutomationSchema } from '@ordo/shared';
import { prisma } from '../../db';
import { Prisma, type TaskAutomation } from '../../generated/prisma/client';
import { createLabelService, type LabelRows } from '../core/labels';

/**
 * Automations of the tasks (« quand … alors … ») of the workspace: a settings list (name, color, image, manual order,
 * archive), each rule on or off, with its trigger, condition and actions (`taskAutomationSchema`). The engine applying
 * them is `task-automation-engine.ts`.
 */

/** Writes of the automations of the tasks. */
export const TASK_AUTOMATION_ROWS: LabelRows<TaskAutomation> = {
  insertOne: (data) => prisma.taskAutomation.create({ data: data as Prisma.TaskAutomationUncheckedCreateInput }),
  writeOne: (id, data) => prisma.taskAutomation.update({ where: { id }, data }),
  removeById: (id) => prisma.taskAutomation.deleteMany({ where: { id } }),
};

/** CRUD of the rules: a name taken is a conflict; the condition may be emptied (every task). */
export const taskAutomations = createLabelService<TaskAutomation>(
  'taskAutomation',
  TASK_AUTOMATION_ROWS,
  { notFound: 'Règle', conflict: 'Une règle porte déjà ce libellé.' },
  {
    schema: taskAutomationSchema,
    clearable: ['condition'],
    // No condition (every task): an empty JSON column.
    stored: (data) => ('condition' in data && data.condition === null ? { ...data, condition: Prisma.DbNull } : data),
  },
);
