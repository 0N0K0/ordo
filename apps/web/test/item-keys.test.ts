import { describe, expect, it } from 'vitest';
import { itemKeys } from '../src/hooks/use-item-keys';

describe('itemKeys', () => {
  it('keeps the key of an object, not of its place', () => {
    const keys = itemKeys<{ url: string }>();
    const [a, b, c] = [{ url: 'a' }, { url: 'b' }, { url: 'c' }];
    const first = keys.keysOf([a, b, c]);
    expect(keys.keysOf([a, c])).toEqual([first[0], first[2]]);
  });

  it('gives its key to an object changed at its place', () => {
    const keys = itemKeys<{ url: string }>();
    const a = { url: 'a' };
    const [key] = keys.keysOf([a]);
    expect(keys.keysOf([{ url: 'ab' }])).toEqual([key]);
  });

  it('moves the keys of values up after one removed', () => {
    const keys = itemKeys<string>();
    const first = keys.keysOf(['1 rue', 'Bât. B', 'Bât. B']);
    keys.removedAt(0);
    expect(keys.keysOf(['Bât. B', 'Bât. B'])).toEqual([first[1], first[2]]);
    const added = keys.keysOf(['Bât. B', 'Bât. B', '']);
    expect(added.slice(0, 2)).toEqual([first[1], first[2]]);
    expect(new Set(added).size).toBe(3);
  });

  it('keeps the keys of values changed in place', () => {
    const keys = itemKeys<string>();
    const first = keys.keysOf(['1 rue']);
    expect(keys.keysOf(['12 rue'])).toEqual(first);
  });

  it('keys the objects of a mixed list by themselves, its empty places by place', () => {
    const keys = itemKeys<{ from: string } | null>();
    const a = { from: '08:00' };
    const first = keys.keysOf([null, a]);
    // The empty place filled: the other item keeps its key.
    const next = keys.keysOf([{ from: '09:00' }, a]);
    expect(next[1]).toBe(first[1]);
  });

  it('never gives the same key twice in a list', () => {
    const keys = itemKeys<{ url: string }>();
    const [a, c] = [{ url: 'a' }, { url: 'c' }];
    keys.keysOf([a]);
    keys.keysOf([c]);
    const both = keys.keysOf([c, a]);
    expect(new Set(both).size).toBe(2);
    expect(new Set(keys.keysOf([a, a])).size).toBe(2);
  });

  it('starts again the places of a list emptied', () => {
    const keys = itemKeys<string>();
    const first = keys.keysOf(['a', 'b']);
    keys.keysOf([]);
    const again = keys.keysOf(['a']);
    expect(first).not.toContain(again[0]);
  });
});
