import { describe, expect, it } from 'vitest';
import { labelledProjectNames, projectColumn, projectsColumn } from '../src/features/projects/lib/project-column';

// The column « Projet » of every table: one project per row (a filter by one project), or several (a filter by any of
// them, their names one under the other); the kind of its filter is that of the filters saved in the views.

/** Names of two projects. */
const NAMES = labelledProjectNames(
  new Map([
    ['p1', 'Maison'],
    ['p2', 'Maison › Jardin'],
  ]),
  [{ value: 'p1', label: 'Maison' }],
);

describe('projectColumn', () => {
  it('shows the path of the project, sorts by it, filters by one project', () => {
    const column = projectColumn<{ projectId: string | null }>(NAMES, (row) => row.projectId);
    expect(column).toMatchObject({ id: 'project', label: 'Projet', bulk: true, groupable: true });
    expect(column.text?.({ projectId: 'p2' })).toBe('Maison › Jardin');
    expect(column.sortValue?.({ projectId: null })).toBeNull();
    expect(column.filter).toMatchObject({ kind: 'choice', options: [{ value: 'p1', label: 'Maison' }] });
    expect((column.filter || undefined)?.value?.({ projectId: 'p1' })).toBe('p1');
  });

  it('keeps the fields given instead (a filter of its own, hidden by default)', () => {
    const filter = { kind: 'choices' as const, value: () => ['p1', 'p2'], options: [] };
    const column = projectColumn<{ projectId: string | null }>(null, (row) => row.projectId, { filter, hiddenByDefault: true });
    expect(column.filter).toBe(filter);
    expect(column.hiddenByDefault).toBe(true);
    expect(column.text?.({ projectId: 'p1' })).toBe('');
  });
});

describe('projectsColumn', () => {
  it('shows the projects of a row one under the other, filters by any of them', () => {
    const column = projectsColumn<{ ids: string[] }>(NAMES, (row) => row.ids, { hiddenByDefault: true });
    const row = { ids: ['p1', 'p2'] };
    expect(column).toMatchObject({ id: 'project', label: 'Projet', bulk: true, groupable: true, hiddenByDefault: true });
    expect(column.values?.(row)).toEqual(['Maison', 'Maison › Jardin']);
    expect(column.text?.(row)).toBe('Maison, Maison › Jardin');
    expect(column.sortValue?.({ ids: [] })).toBeNull();
    expect(column.filter).toMatchObject({ kind: 'choices' });
    expect((column.filter || undefined)?.value?.(row)).toEqual(['p1', 'p2']);
  });
});
