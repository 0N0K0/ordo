import { describe, expect, it } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { cachedEntry } from '../src/features/treasury/api/entry-cache';
import { mergedUnpointed, pointedText, unpointedItems, unpointedText, withPointing, type Unpointed } from '../src/features/treasury/lib/pointing';

// Pointing of entries and lines (`docs/features/finances/treasury.md`, « Pointé »).

/** A card withdrawal pointed, its line « Librairie » pointed, a line without label not pointed. */
const CARD = {
  id: 'card',
  status: 'ACTUAL',
  label: 'Prélèvement carte',
  pointed: true,
  lines: [
    { id: 'book', label: 'Librairie', pointed: true },
    { id: 'food', label: null, pointed: false },
  ],
};

describe('pointing shown at once', () => {
  it('changes the entry and its lines given, apart', () => {
    expect(withPointing(CARD, { entryIds: [], lineIds: ['food'] }, true).lines.map((line) => line.pointed)).toEqual([true, true]);
    const unpointed = withPointing(CARD, { entryIds: ['card'], lineIds: [] }, false);
    expect(unpointed.pointed).toBe(false);
    expect(unpointed.lines.map((line) => line.pointed)).toEqual([true, false]);
  });

  it('leaves an entry none of whose items is given as it is', () => {
    expect(withPointing(CARD, { entryIds: ['other'], lineIds: ['x'] }, false)).toBe(CARD);
  });
});

describe('what a save unpointed', () => {
  it('the entry and the lines pointed before and no longer, a line named by its label, else by its entry', () => {
    const before = { ...CARD, lines: CARD.lines.map((line) => ({ ...line, pointed: true })) };
    const after = { ...CARD, pointed: false, lines: CARD.lines.map((line) => ({ ...line, pointed: false })) };
    expect(unpointedItems(before, after)).toEqual({ entryIds: ['card'], lineIds: ['book', 'food'], holderIds: ['card'], names: ['Prélèvement carte', 'Librairie', 'Prélèvement carte'] });
  });

  it('nothing when nothing changed, the entry unknown before, or now a forecast', () => {
    expect(unpointedItems(CARD, CARD).names).toEqual([]);
    expect(unpointedItems(undefined, { ...CARD, pointed: false }).names).toEqual([]);
    expect(unpointedItems(CARD, { ...CARD, status: 'FORECAST', pointed: false }).names).toEqual([]);
  });
});

describe('messages', () => {
  /**
   * What saves unpointed: entries and lines, named by their ids.
   * @param {string[]} entryIds Entries.
   * @param {string[]} [lineIds] Lines. Optional. Default = none.
   * @returns {Unpointed} Unpointed.
   */
  const unpointed = (entryIds: string[], lineIds: string[] = []): Unpointed => ({ entryIds, lineIds, holderIds: entryIds, names: [...entryIds, ...lineIds] });

  it('tells what is no longer pointed: by name up to three, else counted', () => {
    expect(unpointedText(unpointed(['Pain']))).toBe('« Pain » n’est plus pointé.');
    expect(unpointedText(unpointed(['Pain', 'Glace']))).toBe('« Pain » et « Glace » ne sont plus pointés.');
    expect(unpointedText(unpointed(['A', 'B', 'C', 'D']))).toBe('4 mouvements ne sont plus pointés.');
    expect(unpointedText(unpointed([], ['a', 'b', 'c', 'd']))).toBe('4 lignes ne sont plus pointées.');
    expect(unpointedText(unpointed(['A', 'B'], ['a', 'b', 'c']))).toBe('2 mouvements et 3 lignes ne sont plus pointés.');
  });

  it('the saves of a bulk change are told together', () => {
    const both = mergedUnpointed(unpointed(['A']), { entryIds: [], lineIds: ['l'], holderIds: ['A'], names: ['Ligne'] });
    expect(both).toEqual({ entryIds: ['A'], lineIds: ['l'], holderIds: ['A'], names: ['A', 'Ligne'] });
  });

  it('tells a pointing of rows checked', () => {
    expect(pointedText(3, 'mouvement', true)).toBe('3 mouvements pointés.');
    expect(pointedText(1, 'ligne', false)).toBe('1 ligne dépointée.');
  });
});

describe('an entry of the cache', () => {
  it('is read whole from the lists of entries, never from the few fields of a search', () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(['accounting', 'treasury', 'search', 'carte'], [{ id: 'card', label: 'Prélèvement carte', amount: -100 }]);
    expect(cachedEntry(queryClient, 'card')).toBeUndefined();
    queryClient.setQueryData(['accounting', 'treasury', 'forecasts'], [CARD]);
    expect(cachedEntry(queryClient, 'card')).toBe(CARD);
  });

  it('or the entry opened alone', () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(['accounting', 'treasury', 'entry', 'card'], CARD);
    expect(cachedEntry(queryClient, 'card')).toBe(CARD);
  });
});
