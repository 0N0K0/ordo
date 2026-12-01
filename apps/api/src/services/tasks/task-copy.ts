import { rangeDaysInRule, readDeadTimes, readReminders, readTaskHours, taskHoursSchema, type TaskHours } from '@ordo/shared';
import { parseInput } from '../../graphql/errors';
import { Prisma, type Task } from '../../generated/prisma/client';
import { toJson } from '../core/json';
import { readLinks } from '../core/links';

/**
 * « Horaires » of a copy: those of its task, the days of their hours kept to those their rule offers
 * (`rangeDaysInRule`: none left, every day), checked again (hours that come to overlap: refused); its exceptions as
 * they are (a sub-task inheriting them keeps only its own).
 * @param {TaskHours} hours « Horaires » of the task copied.
 * @returns {TaskHours} « Horaires ».
 */
const copiedHours = (hours: TaskHours): TaskHours => parseInput(taskHoursSchema, { ...hours, cases: hours.cases.map(rangeDaysInRule) });

/** Columns of a task its copy takes as they are (its label, parent, position and links to other rows aside). */
type CopiedColumns = Pick<
  Task,
  | 'description'
  | 'projectId'
  | 'statusId'
  | 'priorityId'
  | 'typeId'
  | 'effort'
  | 'duration'
  | 'startDate'
  | 'endDate'
  | 'deadline'
  | 'minDate'
  | 'location'
  | 'locationLat'
  | 'locationLon'
  | 'links'
  | 'reminders'
  | 'deadTimes'
  | 'slotCondition'
  | 'hours'
>;

/**
 * Values a copy of a task takes from it (`duplicateTask`): every field of its own, « Durée » included, its JSON fields
 * read again in their current shape.
 * @param {CopiedColumns} task Task copied.
 * @returns {object} Prisma data of the copy.
 */
export function copiedTaskValues(task: CopiedColumns) {
  return {
    description: task.description,
    projectId: task.projectId,
    statusId: task.statusId,
    priorityId: task.priorityId,
    typeId: task.typeId,
    effort: task.effort,
    duration: task.duration,
    startDate: task.startDate,
    endDate: task.endDate,
    deadline: task.deadline,
    minDate: task.minDate,
    location: task.location,
    locationLat: task.locationLat,
    locationLon: task.locationLon,
    links: toJson(readLinks(task.links)),
    reminders: toJson(readReminders(task.reminders)),
    deadTimes: toJson(readDeadTimes(task.deadTimes)),
    slotCondition: task.slotCondition === null ? Prisma.DbNull : toJson(task.slotCondition),
    hours: toJson(copiedHours(readTaskHours(task.hours))),
  };
}
