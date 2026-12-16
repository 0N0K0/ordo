import type { ShoppingListProjectSources } from '@ordo/shared';

// Projects of a shopping list: its own field, the projects of its tasks and those of the routines of the occurrences it
// is for (`shoppingListProjectIds`, `shoppingListProject` of `@ordo/shared`), read with one selection.

/** Selection of what puts a shopping list in projects. */
export const LIST_PROJECTS = {
  projectId: true,
  tasks: { select: { task: { select: { projectId: true } } } },
  routineOccurrences: { select: { routine: { select: { projectId: true } } } },
} as const;

/** A shopping list read with `LIST_PROJECTS`. */
export interface ListWithProjects {
  projectId: string | null;
  tasks: { task: { projectId: string | null } }[];
  routineOccurrences: { routine: { projectId: string | null } }[];
}

/**
 * What puts a shopping list read with `LIST_PROJECTS` in projects.
 * @param {ListWithProjects} list Shopping list.
 * @returns {ShoppingListProjectSources} Its project, and those of its tasks and of the routines of its occurrences.
 */
export const listProjectSources = (list: ListWithProjects): ShoppingListProjectSources => ({
  projectId: list.projectId,
  taskProjectIds: list.tasks.map((link) => link.task.projectId),
  routineProjectIds: list.routineOccurrences.map((link) => link.routine.projectId),
});
