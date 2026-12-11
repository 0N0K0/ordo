import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { cachedFind } from '../src/api/mutation';

/** A delivery of a period, as a query holds it. */
type Row = { id: string; label: string };

describe('lecture d’un élément dans le cache', () => {
  it('every query by default; with active, only those in use, the most recently updated first', () => {
    const client = new QueryClient();
    client.setQueryData<Row[]>(['deliveries', 'old'], [{ id: 'd', label: 'ancienne' }], { updatedAt: 1 });
    client.setQueryData<Row[]>(['deliveries', 'week'], [{ id: 'd', label: 'semaine' }], { updatedAt: 2 });
    client.setQueryData<Row[]>(['deliveries', 'day'], [{ id: 'd', label: 'jour' }], { updatedAt: 3 });
    const find = (active: boolean) => cachedFind<Row[], Row>(client, ['deliveries'], (data) => data, (row) => row.id === 'd', { active })?.label;
    expect(find(false)).toBe('ancienne');
    // None in use: nothing read.
    expect(find(true)).toBeUndefined();
    const week = new QueryObserver(client, { queryKey: ['deliveries', 'week'], queryFn: () => [], staleTime: Infinity });
    const day = new QueryObserver(client, { queryKey: ['deliveries', 'day'], queryFn: () => [], staleTime: Infinity });
    const stopWeek = week.subscribe(() => {});
    const stopDay = day.subscribe(() => {});
    expect(find(true)).toBe('jour');
    // The week updated since: read first.
    client.setQueryData<Row[]>(['deliveries', 'week'], [{ id: 'd', label: 'semaine reçue' }], { updatedAt: 4 });
    expect(find(true)).toBe('semaine reçue');
    stopWeek();
    stopDay();
  });
});
