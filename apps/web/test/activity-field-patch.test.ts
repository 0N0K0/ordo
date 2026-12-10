import { DEFAULT_RECURRENCE } from '@ordo/shared';
import { describe, expect, it } from 'vitest';
import { itemMutations } from '../src/components/settings/settings-api';
import { alarmPatch } from '../src/features/alarms/lib/alarm-input';
import { routinePatch, routineTouchedKeys } from '../src/features/routines/lib/routine-patch';
import { routinesKey, tasksQueryKey } from '../src/api/query-keys';

/** A sub-routine as saved: its beneficiaries its own, its « quand » inherited, opening on the 15th of a monthly rule. */
const SAVED = {
  inheritedFields: ['RECURRENCE', 'MOMENTS'],
  recurrence: { ...DEFAULT_RECURRENCE, frequency: 'MONTHLY' as const },
  cases: [],
  opensOn: { mode: 'DAY', day: 15, month: null },
};

describe('patch of a routine from its panel: the fields changed only', () => {
  it('« Rétablir l’héritage »: the field made inherited, the parent’s values left to the API', () => {
    expect(routinePatch({ beneficiaryIds: ['bob'], beneficiaryRelationIds: [], inheritedFields: ['RECURRENCE', 'MOMENTS', 'BENEFICIARIES'] }, SAVED)).toEqual({ inherit: ['BENEFICIARIES'] });
  });

  it('« Vider »: the field emptied on purpose, its empty values left to the API', () => {
    expect(routinePatch({ moments: [], fromTime: null, dueTime: null, inheritedFields: ['RECURRENCE'] }, SAVED)).toEqual({ clear: ['MOMENTS'] });
  });

  it('made top-level (the list emptied without values): nothing emptied, left to the API', () => {
    expect(routinePatch({ parentId: null, inheritedFields: [] }, SAVED)).toEqual({ parentId: null });
  });

  it('a label, an empty description (none), moments without their first times', () => {
    expect(routinePatch({ label: 'Arroser' }, SAVED)).toEqual({ label: 'Arroser' });
    expect(routinePatch({ description: '' }, SAVED)).toEqual({ description: null });
    const moments = [{ fromTime: '07:00', dueTime: '08:00', optional: false }];
    expect(routinePatch({ moments, fromTime: '07:00', dueTime: '08:00' }, SAVED)).toEqual({ moments });
  });

  it('a repetition its « Ouverture » no longer fits: the « Ouverture » kept (the API refuses it, its error said); one it fits: kept', () => {
    const daily = { ...DEFAULT_RECURRENCE, frequency: 'DAILY' as const };
    expect(routinePatch({ recurrence: daily }, SAVED)).toEqual({ recurrence: daily });
    const monthly = { ...DEFAULT_RECURRENCE, frequency: 'MONTHLY' as const, interval: 2 };
    expect(routinePatch({ recurrence: monthly }, SAVED)).toEqual({ recurrence: monthly });
  });
});

describe('what a patch of a routine reloads besides the routines written from its answer', () => {
  it('its own fields, also made inherited again or emptied: nothing', () => {
    expect(routineTouchedKeys({ label: 'Arroser' })).toEqual([]);
    expect(routineTouchedKeys({ inherit: ['BENEFICIARIES'] })).toEqual([]);
    expect(routineTouchedKeys({ clear: ['LOCATION'] })).toEqual([]);
  });

  it('its « quand »: the routines (their occurrences); its project or parent: the tasks too', () => {
    expect(routineTouchedKeys({ moments: [] })).toEqual([routinesKey]);
    expect(routineTouchedKeys({ inherit: ['MOMENTS'] })).toEqual([routinesKey]);
    expect(routineTouchedKeys({ restoredExceptions: ['2026-12-01'] })).toEqual([routinesKey]);
    expect(routineTouchedKeys({ projectId: 'project' })).toEqual([routinesKey, tasksQueryKey]);
  });
});

describe('patch of an alarm from its panel', () => {
  const saved = { minutes: null, startDate: null, time: null };

  it('the fields changed only; an empty note is none', () => {
    expect(alarmPatch({ label: 'Pause' }, saved)).toEqual({ label: 'Pause' });
    expect(alarmPatch({ note: '' }, saved)).toEqual({ note: null });
  });

  it('another type takes the fields it needs as the form shows them', () => {
    expect(alarmPatch({ type: 'TRACKING_DURATION' }, saved)).toEqual({ type: 'TRACKING_DURATION', minutes: 50 });
    expect(alarmPatch({ type: 'REMINDER' }, { minutes: 50, startDate: '2026-12-10', time: '10:00' })).toEqual({ type: 'REMINDER', startDate: '2026-12-10', time: '10:00' });
  });
});

describe('update of an item of a settings list', () => {
  /**
   * Update of a list recording what it sends.
   * @returns {{ sent: unknown[], update: Function }} Inputs sent, update.
   */
  const listOf = () => {
    const sent: unknown[] = [];
    const { update } = itemMutations<{ label: string; color: string }, { label: string; color: string | null }>(
      { create: { mutateAsync: async () => 'id' }, update: { mutateAsync: async ({ input }: { id: string; input: Partial<{ label: string; color: string | null }> }) => sent.push(input) } },
      (values) => ({ label: values.label, color: values.color || null }),
    );
    return { sent, update };
  };

  it('the fields changed only', async () => {
    const { sent, update } = listOf();
    await update('a', { label: 'Bio' }, { label: 'Marché', color: '#123456' });
    expect(sent).toEqual([{ label: 'Bio' }]);
  });

  it('a field put back to its value before the list is reloaded: sent, compared with the last values sent', async () => {
    const { sent, update } = listOf();
    // Sent « Bio » just before; the list still shows « Marché »: « Marché » given back goes.
    await update('a', { label: 'Marché' }, { label: 'Bio', color: '#123456' });
    expect(sent).toEqual([{ label: 'Marché' }]);
  });

  it('a color emptied: the color as its input holds it (none)', async () => {
    const { sent, update } = listOf();
    await update('a', { color: '' }, { label: 'Marché', color: '#123456' });
    expect(sent).toEqual([{ color: null }]);
  });
});
