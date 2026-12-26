import { useQuery } from '@tanstack/react-query';
import type { TaskAutomationReport, TaskImportCheck, TaskImportChoice } from '@ordo/shared';
import { graphql } from '../../../graphql';
import { execute } from '../../../api/graphql-client';
import { useInvalidatingMutation } from '../../../api/mutation';
import { CATEGORY_HOLDING_KEYS, tasksQueryKey } from '../../../api/query-keys';
import { sameFileCheck } from '../lib/task-import';

/** What an import gives back: its check, whether the tasks were written, and the rules of the workspace applied after it. */
export type TaskImportResult = TaskImportCheck & { imported: boolean; automations: TaskAutomationReport[] };

/** A table of tasks to check or import: the project, the CSV text, the rows chosen by hand. */
export interface TaskImportRequest {
  projectId: string;
  text: string;
  choices: readonly TaskImportChoice[];
}

const TaskImportCheckDocument = graphql(`
  query TaskImportCheck($projectId: ID!, $text: String!, $choices: [TaskImportChoiceInput!]) {
    taskImportCheck(projectId: $projectId, text: $text, choices: $choices)
  }
`);

const ImportTasksDocument = graphql(`
  mutation ImportTasks($projectId: ID!, $text: String!, $choices: [TaskImportChoiceInput!]) {
    importTasks(projectId: $projectId, text: $text, choices: $choices)
  }
`);

/**
 * Simulation of the import of a table of tasks into a project, nothing written (`taskImportCheck`): asked again at each
 * choice, the check of before of the same file kept shown meanwhile (never that of another file). Never cached once its
 * panel is closed; a refusal of the API shown at once (not tried again).
 * @param {TaskImportRequest & { file: number }} request Project, text and choices; `file`: a number changed at each file read (the key of its text).
 * @param {boolean} enabled A file is read.
 * @returns {UseQueryResult<TaskImportCheck>} Query state.
 */
export function useTaskImportCheck({ projectId, text, choices, file }: TaskImportRequest & { file: number }, enabled: boolean) {
  return useQuery({
    // Out of the tasks key: an import (which reloads them) does not check the table again.
    queryKey: ['task-import-check', projectId, file, choices],
    queryFn: async () => (await execute(TaskImportCheckDocument, { projectId, text, choices: [...choices] })).taskImportCheck as TaskImportCheck,
    enabled,
    placeholderData: (previous, previousQuery) => sameFileCheck(previous, previousQuery?.queryKey, file),
    retry: false,
    gcTime: 0,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
}

/**
 * Imports a table of tasks into a project (`importTasks`), all or nothing; the tasks and the values the import may
 * create (priorities, milestones, categories) reloaded.
 * @returns {UseMutationResult<TaskImportResult, Error, TaskImportRequest>} Mutation state.
 */
export function useImportTasks() {
  return useInvalidatingMutation(
    async ({ projectId, text, choices }: TaskImportRequest) => (await execute(ImportTasksDocument, { projectId, text, choices: [...choices] })).importTasks as TaskImportResult,
    { invalidate: [tasksQueryKey, ...CATEGORY_HOLDING_KEYS] },
  );
}
