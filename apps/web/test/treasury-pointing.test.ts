import { describe, expect, it } from 'vitest';
import { DRAFT_POINTED_MESSAGE } from '@ordo/shared';
import { QueryClient } from '@tanstack/react-query';
import { cachedEntry } from '../src/features/treasury/api/entry-cache';
import { entryPointable, linePointable, mergedUnpointed, NOTHING_UNPOINTED, pointedLine, pointedText, unpointedItems, unpointedText, withPointing, type Unpointed } from '../src/features/treasury/lib/pointing';
import { pointingOf } from '../src/features/treasury/hooks/use-pointing';

// Pointing of entries and lines (`docs/features/finances/treasury.md`, « Pointé »).

/** A card withdrawal pointed, its line « Librairie » pointed, a line without label not pointed. */
const CARD = {
  id: 'card',
  status: 'ACTUAL',
  label: 'Prélèvement carte',
  recurrence: null,
  draft: false,
  pointed: true,
  pointedOccurrences: [] as string[],
  lines: [
    { id: 'book', label: 'Librairie', pointed: true, pointedOccurrences: [] as string[] },
    { id: 'food', label: null, pointed: false, pointedOccurrences: [] as string[] },
  ],
};

/** A repeated forecast « Loyer »: its occurrence of 5 November pointed, the part of its line « Loyer » in it too. */
const RENT = {
  id: 'rent',
  status: 'FORECAST',
  label: 'Loyer',
  recurrence: { frequency: 'MONTHLY' },
  draft: false,
  pointed: false,
  pointedOccurrences: ['2026-11-05'],
  lines: [{ id: 'base', label: 'Loyer', pointed: false, pointedOccurrences: ['2026-11-05'] }],
};

/** No item. */
const NONE = { entryIds: [], lineIds: [], occurrences: [], lineOccurrences: [] };

describe('pointing shown at once', () => {
  it('changes the entry and its lines given, apart', () => {
    expect(withPointing(CARD, { ...NONE, lineIds: ['food'] }, true).lines.map((line) => line.pointed)).toEqual([true, true]);
    const unpointed = withPointing(CARD, { ...NONE, entryIds: ['card'] }, false);
    expect(unpointed.pointed).toBe(false);
    expect(unpointed.lines.map((line) => line.pointed)).toEqual([true, false]);
  });

  it('leaves an entry none of whose items is given as it is', () => {
    expect(withPointing(CARD, { ...NONE, entryIds: ['other'], lineIds: ['x'] }, false)).toBe(CARD);
  });

  it('an occurrence of a repeated forecast alone: the others and the series untouched', () => {
    const pointed = withPointing(RENT, { ...NONE, occurrences: [{ entryId: 'rent', day: '2026-12-05' }] }, true);
    expect(pointed.pointedOccurrences).toEqual(['2026-11-05', '2026-12-05']);
    expect(pointed.pointed).toBe(false);
    const unpointed = withPointing(pointed, { ...NONE, occurrences: [{ entryId: 'rent', day: '2026-11-05' }] }, false);
    expect(unpointed.pointedOccurrences).toEqual(['2026-12-05']);
    expect(unpointed.lines[0].pointedOccurrences).toEqual(['2026-11-05']);
    expect(withPointing(RENT, { ...NONE, lineOccurrences: [{ lineId: 'base', day: '2026-11-05' }] }, false).lines[0].pointedOccurrences).toEqual([]);
  });
});

describe('items to point', () => {
  it('an entry or a simple forecast as a whole; a repeated forecast by its occurrence shown, none without one', () => {
    expect(entryPointable(CARD)).toEqual({ entryId: 'card', pointed: true });
    expect(entryPointable(RENT, '2026-11-05')).toEqual({ entryId: 'rent', day: '2026-11-05', pointed: true });
    expect(entryPointable(RENT, '2026-12-05')).toEqual({ entryId: 'rent', day: '2026-12-05', pointed: false });
    expect(entryPointable(RENT)).toBeNull();
  });

  it('a forecast that is a draft, an occurrence or a line of one: refused, with its reason, unless pointed', () => {
    const draft = { ...RENT, draft: true };
    expect(entryPointable(draft, '2026-12-05')).toEqual({ entryId: 'rent', day: '2026-12-05', pointed: false, refusal: DRAFT_POINTED_MESSAGE });
    expect(entryPointable({ ...draft, recurrence: null })).toMatchObject({ refusal: DRAFT_POINTED_MESSAGE });
    expect(linePointable(draft, 'base', false, '2026-12-05')).toMatchObject({ refusal: DRAFT_POINTED_MESSAGE });
    // Pointed already: it may still be unpointed.
    expect(entryPointable(draft, '2026-11-05')).toEqual({ entryId: 'rent', day: '2026-11-05', pointed: true });
  });

  it('a line: its own pointing, of a repeated forecast its part in the occurrence shown', () => {
    expect(pointedLine(CARD, CARD.lines[0], null)).toBe(true);
    expect(pointedLine(RENT, RENT.lines[0], '2026-11-05')).toBe(true);
    expect(pointedLine(RENT, RENT.lines[0], '2026-12-05')).toBe(false);
    expect(pointedLine(RENT, RENT.lines[0], null)).toBeNull();
    expect(pointedLine(CARD, undefined, null)).toBeNull();
  });

  it('sent as entries, lines, occurrences and parts of lines in them', () => {
    const items = [{ entryId: 'card', pointed: false }, { entryId: 'card', lineId: 'book', pointed: false }, { entryId: 'rent', day: '2026-12-05', pointed: false }, { entryId: 'rent', lineId: 'base', day: '2026-12-05', pointed: false }];
    expect(pointingOf(items, true)).toEqual({
      entryIds: ['card'],
      lineIds: ['book'],
      occurrences: [{ entryId: 'rent', day: '2026-12-05' }],
      lineOccurrences: [{ lineId: 'base', day: '2026-12-05' }],
      holderIds: ['card', 'rent'],
      pointed: true,
    });
  });
});

describe('what a save unpointed', () => {
  it('the entry and the lines pointed before and no longer, a line named by its label, else by its entry', () => {
    const before = { ...CARD, lines: CARD.lines.map((line) => ({ ...line, pointed: true })) };
    const after = { ...CARD, pointed: false, lines: CARD.lines.map((line) => ({ ...line, pointed: false })) };
    expect(unpointedItems(before, after)).toEqual({ ...NONE, entryIds: ['card'], lineIds: ['book', 'food'], holderIds: ['card'], names: ['« Prélèvement carte »', '« Librairie »', '« Prélèvement carte »'] });
  });

  it('the occurrences of a repeated forecast and the parts of its lines no longer pointed, named with their day', () => {
    const after = { ...RENT, pointedOccurrences: [], lines: [{ ...RENT.lines[0], pointedOccurrences: [] }] };
    const unpointed = unpointedItems(RENT, after);
    expect(unpointed).toMatchObject({ occurrences: [{ entryId: 'rent', day: '2026-11-05' }], lineOccurrences: [{ lineId: 'base', day: '2026-11-05' }], holderIds: ['rent'] });
    expect(unpointed.names).toHaveLength(2);
    expect(unpointed.names[0]).toMatch(/^« Loyer » du /);
  });

  it('only what can be pointed again as it is now: a forecast repeating now, or no longer, is named only', () => {
    const repeating = unpointedItems(CARD, { ...CARD, status: 'FORECAST', recurrence: { frequency: 'MONTHLY' }, pointed: false, lines: CARD.lines.map((line) => ({ ...line, pointed: false })) });
    expect(repeating).toMatchObject({ entryIds: [], lineIds: [], holderIds: [], names: ['« Prélèvement carte »', '« Librairie »'] });
    const single = unpointedItems(RENT, { ...RENT, recurrence: null, pointedOccurrences: [], lines: [{ ...RENT.lines[0], pointedOccurrences: [] }] });
    expect(single).toMatchObject({ occurrences: [], lineOccurrences: [], holderIds: [] });
    expect(single.names).toHaveLength(2);
  });

  it('a line of the split as an item: of a repeated forecast, its part in the occurrence shown', () => {
    expect(linePointable(CARD, 'book', true, null)).toEqual({ entryId: 'card', lineId: 'book', pointed: true });
    expect(linePointable(RENT, 'base', false, '2026-12-05')).toEqual({ entryId: 'rent', lineId: 'base', day: '2026-12-05', pointed: false });
    expect(linePointable(CARD, null, false, null)).toBeNull();
    expect(linePointable(RENT, 'base', null, null)).toBeNull();
  });

  it('nothing when nothing changed, or the entry unknown before', () => {
    expect(unpointedItems(CARD, CARD)).toEqual(NOTHING_UNPOINTED);
    expect(unpointedItems(undefined, { ...CARD, pointed: false }).names).toEqual([]);
  });
});

describe('messages', () => {
  /**
   * What saves unpointed: entries and lines, named by their ids.
   * @param {string[]} entryIds Entries.
   * @param {string[]} [lineIds] Lines. Optional. Default = none.
   * @returns {Unpointed} Unpointed.
   */
  const unpointed = (entryIds: string[], lineIds: string[] = []): Unpointed => ({ ...NONE, entryIds, lineIds, holderIds: entryIds, names: [...entryIds, ...lineIds].map((name) => `« ${name} »`) });

  it('tells what is no longer pointed: by name up to three, else counted', () => {
    expect(unpointedText(unpointed(['Pain']))).toBe('« Pain » n’est plus pointé.');
    expect(unpointedText(unpointed(['Pain', 'Glace']))).toBe('« Pain » et « Glace » ne sont plus pointés.');
    expect(unpointedText(unpointed(['A', 'B', 'C', 'D']))).toBe('4 mouvements ne sont plus pointés.');
    expect(unpointedText(unpointed([], ['a', 'b', 'c', 'd']))).toBe('4 lignes ne sont plus pointées.');
    expect(unpointedText(unpointed(['A', 'B'], ['a', 'b', 'c']))).toBe('2 mouvements et 3 lignes ne sont plus pointés.');
    // An occurrence counts as an entry.
    expect(unpointedText({ ...unpointed(['A', 'B', 'C']), occurrences: [{ entryId: 'rent', day: '2026-11-05' }], names: ['a', 'b', 'c', 'd'] })).toBe('4 mouvements ne sont plus pointés.');
  });

  it('the saves of a bulk change are told together', () => {
    const both = mergedUnpointed(unpointed(['A']), { ...NONE, lineIds: ['l'], holderIds: ['A'], names: ['« Ligne »'] });
    expect(both).toEqual({ ...NONE, entryIds: ['A'], lineIds: ['l'], holderIds: ['A'], names: ['« A »', '« Ligne »'] });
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
