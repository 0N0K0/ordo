import { describe, expect, it } from 'vitest';
import { movedTabParams, shownTab } from '../src/components/tabs/use-url-tab';

/** Tabs of the test. */
const TABS = ['overview', 'tasks', 'lists'] as const;

describe('ancien onglet déplacé', () => {
  it('shows the tab a former one became at once, and puts it in the address', () => {
    expect(shownTab('sheets', TABS, 'overview', { tab: 'lists' })).toBe('lists');
    expect(movedTabParams('tab', { tab: 'lists' }, 'overview')).toEqual({ tab: 'lists' });
  });

  it('removes the tab when it became the fallback, and sets the parameters of a tab moved elsewhere', () => {
    expect(movedTabParams('tab', { tab: 'overview' }, 'overview')).toEqual({ tab: null });
    expect(shownTab('settings', TABS, 'overview', { changes: { settings: '1' }, only: true })).toBe('overview');
    expect(movedTabParams('tab', { changes: { settings: '1' }, only: true }, 'overview')).toEqual({ settings: '1', tab: null });
  });

  it('shows a known tab as asked, and the fallback for an unknown one', () => {
    expect(shownTab('tasks', TABS, 'overview')).toBe('tasks');
    expect(shownTab('nope', TABS, 'overview')).toBe('overview');
    expect(shownTab(null, TABS, 'overview')).toBe('overview');
  });
});
