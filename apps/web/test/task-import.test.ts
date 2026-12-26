import type { TaskImportRow } from '@ordo/shared';
import { describe, expect, it } from 'vitest';
import {
  NEW_TASK_CHOICE,
  allToChooseNew,
  choiceOfValue,
  importBlockReason,
  importButtonHint,
  sameFileCheck,
  importSummaryText,
  rowChoiceGroups,
  rowChoiceValue,
  splitImportErrors,
  withChoice,
} from '../src/features/tasks/lib/task-import';

// The preview of an import of tasks (`docs/business-rules/activities/tasks.md`, import): the rows to choose are chosen
// by hand, all made new at once, and « Importer » waits for no refusal and no row to choose.

/**
 * A row of a check.
 * @param {Partial<TaskImportRow>} fields Fields given.
 * @returns {TaskImportRow} Row.
 */
const row = (fields: Partial<TaskImportRow>): TaskImportRow => ({ line: 2, key: '1', label: 'Socle', match: 'LABEL', taskId: null, candidates: [], changes: [], ...fields });

const TASKS = [
  { id: 'a', number: 1, label: 'Socle', archived: false, importRef: null },
  { id: 'b', number: 2, label: 'Socle', archived: true, importRef: null },
  { id: 'c', number: 3, label: 'Autre', archived: false, importRef: null },
  { id: 'd', number: 4, label: 'Importée', archived: false, importRef: '9' },
];

describe('withChoice', () => {
  it('sets, replaces and removes the choice of a row', () => {
    const one = withChoice([], '1', 'a');
    expect(one).toEqual([{ key: '1', taskId: 'a' }]);
    expect(withChoice(one, '1', null)).toEqual([{ key: '1', taskId: null }]);
    expect(withChoice(one, '1', undefined)).toEqual([]);
    expect(withChoice(one, '2', 'c')).toEqual([
      { key: '1', taskId: 'a' },
      { key: '2', taskId: 'c' },
    ]);
  });
});

describe('allToChooseNew', () => {
  it('makes every row to choose a new task, keeping the other choices', () => {
    const rows = [row({ key: '1', match: 'TO_CHOOSE' }), row({ key: '2', match: 'CHOSEN', taskId: 'c' }), row({ key: '3', match: 'TO_CHOOSE' }), row({ key: '4', match: 'LABEL', taskId: 'a' })];
    expect(allToChooseNew([{ key: '2', taskId: 'c' }], rows)).toEqual([
      { key: '2', taskId: 'c' },
      { key: '1', taskId: null },
      { key: '3', taskId: null },
    ]);
  });
});

describe('choice of a row', () => {
  it('reads a new task, a task, or none from the select', () => {
    expect(rowChoiceValue(row({ match: 'NEW' }))).toBe(NEW_TASK_CHOICE);
    expect(rowChoiceValue(row({ match: 'LABEL', taskId: 'a' }))).toBe('a');
    expect(rowChoiceValue(row({ match: 'TO_CHOOSE' }))).toBeNull();
    expect(choiceOfValue(NEW_TASK_CHOICE)).toBeNull();
    expect(choiceOfValue('a')).toBe('a');
    expect(choiceOfValue(null)).toBeUndefined();
  });

  it('offers « Nouvelle tâche », the candidates, then the other tasks, never one taken or with another ID', () => {
    const rows = [row({ key: '1', match: 'TO_CHOOSE', candidates: [TASKS[0], TASKS[1]] }), row({ key: '2', match: 'LABEL', taskId: 'a' })];
    const groups = rowChoiceGroups(rows[0], rows, TASKS);
    expect(groups.map((group) => group.items.map((item) => item.value))).toEqual([[NEW_TASK_CHOICE], ['b'], ['c']]);
    expect(groups[1].items[0].label).toBe('#2 Socle (archivée)');
    // A task chosen for a row stays offered to it, an archived one marked.
    const chosen = [row({ key: '1', match: 'CHOSEN', taskId: 'b' }), row({ key: '2', match: 'LABEL', taskId: 'a' })];
    expect(rowChoiceGroups(chosen[0], chosen, TASKS)[1].items).toEqual([
      { value: 'b', label: '#2 Socle (archivée)' },
      { value: 'c', label: '#3 Autre' },
    ]);
    // The task a row found by its label stays offered to it.
    expect(rowChoiceGroups(rows[1], rows, TASKS).flatMap((group) => group.items.map((item) => item.value))).toEqual([NEW_TASK_CHOICE, 'a', 'b', 'c']);
  });
});

describe('importBlockReason', () => {
  it('waits for the refusals to be fixed, then for the rows to choose', () => {
    const toChoose = [row({ key: '1', match: 'TO_CHOOSE' }), row({ key: '2', match: 'TO_CHOOSE' })];
    expect(importBlockReason({ rows: toChoose, errors: [{ line: 2, key: '1', message: 'Libellé vide.' }] })).toBe('1 refus à corriger, dans le fichier ou les choix.');
    expect(importBlockReason({ rows: toChoose, errors: [] })).toBe('2 lignes à choisir : une tâche du projet ou « Nouvelle tâche ».');
    expect(importBlockReason({ rows: [row({ match: 'NEW' }), row({ key: '2', match: 'IMPORT_REF', taskId: 'd' })], errors: [] })).toBeNull();
  });
});

describe('importButtonHint', () => {
  it('says why « Importer » waits: no file, a failed check, a check running, then the check itself', () => {
    const check = { rows: [row({ match: 'NEW' })], errors: [] };
    expect(importButtonHint({ hasFile: false, failed: false, checking: false, check })).toBe('Choisissez d’abord un fichier.');
    expect(importButtonHint({ hasFile: true, failed: true, checking: false, check: undefined })).toBe('Vérification impossible : voir l’erreur au-dessus.');
    expect(importButtonHint({ hasFile: true, failed: false, checking: true, check })).toBe('Vérification du tableau en cours…');
    expect(importButtonHint({ hasFile: true, failed: false, checking: false, check: undefined })).toBe('Vérification du tableau en cours…');
    expect(importButtonHint({ hasFile: true, failed: false, checking: false, check: { rows: [row({ match: 'TO_CHOOSE' })], errors: [] } })).toBe('1 ligne à choisir : une tâche du projet ou « Nouvelle tâche ».');
    expect(importButtonHint({ hasFile: true, failed: false, checking: false, check })).toBeNull();
  });
});

describe('sameFileCheck', () => {
  it('keeps the check before for the same file only', () => {
    const before = { rows: [], errors: [] };
    expect(sameFileCheck(before, ['task-import-check', 'p', 2, []], 2)).toBe(before);
    expect(sameFileCheck(before, ['task-import-check', 'p', 1, []], 2)).toBeUndefined();
    expect(sameFileCheck(undefined, undefined, 2)).toBeUndefined();
  });
});

describe('splitImportErrors', () => {
  it('puts each refusal on its row, the others apart', () => {
    const split = splitImportErrors({
      rows: [row({ key: '1' })],
      errors: [
        { line: 2, key: '1', message: 'A' },
        { line: null, key: null, message: 'B' },
        { line: null, key: '7', message: 'C' },
      ],
    });
    expect([...split.byKey]).toEqual([['1', ['A']]]);
    expect(split.general.map((error) => error.message)).toEqual(['B', 'C']);
  });
});

describe('importSummaryText', () => {
  it('counts the tasks and the links added', () => {
    expect(importSummaryText({ created: 3, updated: 1, unchanged: 0, blocks: 2, relations: 1 })).toBe('3 tâches créées, 1 modifiée, 0 inchangée ; 2 liens « bloque » et 1 lien « relative à » ajoutés.');
    expect(importSummaryText({ created: 0, updated: 0, unchanged: 2, blocks: 0, relations: 0 })).toBe('0 tâche créée, 0 modifiée, 2 inchangées.');
  });
});
