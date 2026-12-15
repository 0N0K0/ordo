import { describe, expect, it } from 'vitest';
import { contrastRatio, PAGE_BACKGROUNDS, readableOn, readableOnFill } from '../src/lib/contrast';

describe('contrastRatio', () => {
  it('black on white is 21, a colour on itself 1', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrastRatio('#fff', '#ffffff')).toBeCloseTo(1, 5);
  });

  it('cannot read a name or a variable', () => {
    expect(contrastRatio('gray', '#ffffff')).toBeNull();
    expect(contrastRatio('var(--mantine-color-gray-6)', '#ffffff')).toBeNull();
  });
});

describe('readableOn: colour of an icon on the page', () => {
  it('keeps a colour readable on the page (3:1 at least)', () => {
    expect(readableOn('#1971c2', PAGE_BACKGROUNDS.light)).toBe('#1971c2');
    expect(readableOn('#ffd43b', PAGE_BACKGROUNDS.dark)).toBe('#ffd43b');
  });

  it('drops a pale colour on a light page, a dark one on a dark page, and one it cannot read', () => {
    expect(readableOn('#ffd43b', PAGE_BACKGROUNDS.light)).toBeNull();
    expect(readableOn('#1a1b4b', PAGE_BACKGROUNDS.dark)).toBeNull();
    expect(readableOn('var(--x)', PAGE_BACKGROUNDS.light)).toBeNull();
    expect(readableOn(undefined, PAGE_BACKGROUNDS.light)).toBeNull();
  });
});

describe('readableOnFill: colour of an icon on a chip or on the page', () => {
  it('a chip filled in the colour of the item: the icon in the same colour is dropped (the text colour then)', () => {
    expect(readableOnFill('#1971c2', '#1971c2', PAGE_BACKGROUNDS.light)).toBeNull();
  });

  it('a chip of another colour (the edge of its calendar on a fill): kept when readable on the fill', () => {
    expect(readableOnFill('#000000', '#ffd43b', PAGE_BACKGROUNDS.dark)).toBe('#000000');
    expect(readableOnFill('#ffe066', '#ffd43b', PAGE_BACKGROUNDS.dark)).toBeNull();
  });

  it('no fill, or transparent: read on the page', () => {
    expect(readableOnFill('#1971c2', 'transparent', PAGE_BACKGROUNDS.light)).toBe('#1971c2');
    expect(readableOnFill('#1971c2', null, PAGE_BACKGROUNDS.light)).toBe('#1971c2');
    expect(readableOnFill('#ffd43b', undefined, PAGE_BACKGROUNDS.light)).toBeNull();
  });

  it('a fill it cannot read (a variable): the text colour', () => {
    expect(readableOnFill('#1971c2', 'var(--mantine-color-gray-6)', PAGE_BACKGROUNDS.light)).toBeNull();
  });
});
