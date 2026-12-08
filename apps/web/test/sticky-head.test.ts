import { describe, expect, it } from 'vitest';
import { headShift, movesArea, TABLE_BAR_ATTRIBUTE, TABLE_SCROLLER_ATTRIBUTE, tableBar } from '../src/components/data-table/table/sticky-head';

/** A node of a fake page: its attributes, its parent and the sibling before it. */
interface FakeNode {
  name: string;
  attributes: string[];
  parentElement: FakeNode | null;
  previousElementSibling: FakeNode | null;
  hasAttribute: (name: string) => boolean;
}

/**
 * A node of a fake page, put as the last child of its parent (the elements `tableBar` walks through).
 * @param {string} name Name, to tell the nodes apart.
 * @param {FakeNode | null} parent Parent, or null.
 * @param {FakeNode | null} previous Sibling before it, or null.
 * @param {string[]} [attributes] Its attributes. Optional.
 * @returns {FakeNode} Node.
 */
function node(name: string, parent: FakeNode | null, previous: FakeNode | null, attributes: string[] = []): FakeNode {
  return { name, attributes, parentElement: parent, previousElementSibling: previous, hasAttribute: (attribute) => attributes.includes(attribute) };
}

/**
 * Bar found for a scrolling area of the fake page.
 * @param {FakeNode} scroller Scrolling area.
 * @returns {string | undefined} Name of the bar, or nothing.
 */
const barOf = (scroller: FakeNode) => (tableBar(scroller as unknown as HTMLElement) as unknown as FakeNode | null)?.name;

describe('headShift', () => {
  it('leaves the header at the top while the bar is above the scrolling area', () => {
    expect(headShift({ barBottom: 200, top: 200, height: 500, headHeight: 40 })).toBe(0);
    expect(headShift({ barBottom: 150, top: 300, height: 500, headHeight: 40 })).toBe(0);
  });

  it('moves it down by what the stuck bar hides of the area', () => {
    expect(headShift({ barBottom: 160, top: 60, height: 500, headHeight: 40 })).toBe(100);
  });

  it('never below the bottom of the area: it leaves with the last rows', () => {
    expect(headShift({ barBottom: 160, top: -400, height: 500, headHeight: 40 })).toBe(460);
  });
});

describe('tableBar', () => {
  it('finds the bar of the table, just before its scrolling area', () => {
    const table = node('table', null, null);
    const bar = node('bar', table, null, [TABLE_BAR_ATTRIBUTE]);
    expect(barOf(node('scroller', table, bar, [TABLE_SCROLLER_ATTRIBUTE]))).toBe('bar');
  });

  it('finds the bar of the page above a table without its own (framed: in a paper)', () => {
    const page = node('page', null, null);
    const bar = node('page bar', page, null, [TABLE_BAR_ATTRIBUTE]);
    const table = node('table', page, bar);
    const paper = node('paper', table, null);
    expect(barOf(node('scroller', paper, null, [TABLE_SCROLLER_ATTRIBUTE]))).toBe('page bar');
  });

  it('never looks beyond the scrolling area of another table (the lines of a row)', () => {
    const page = node('page', null, null);
    const outerBar = node('outer bar', page, null, [TABLE_BAR_ATTRIBUTE]);
    const outer = node('outer scroller', page, outerBar, [TABLE_SCROLLER_ATTRIBUTE]);
    const row = node('row', outer, null);
    expect(barOf(node('inner scroller', row, null, [TABLE_SCROLLER_ATTRIBUTE]))).toBeUndefined();
  });

  it('finds nothing on a page without bar', () => {
    expect(barOf(node('scroller', node('page', null, null), null, [TABLE_SCROLLER_ATTRIBUTE]))).toBeUndefined();
  });
});

describe('movesArea', () => {
  const document = {};
  const scroller = { ownerDocument: document } as unknown as HTMLElement;
  const parent = { contains: (node: unknown) => node === scroller };
  const beside = { contains: () => false };

  it('measures again when the page or a parent of the area scrolls', () => {
    expect(movesArea(document as EventTarget, scroller)).toBe(true);
    expect(movesArea(parent as unknown as EventTarget, scroller)).toBe(true);
  });

  it('not when the rows of the table scroll, nor something beside it (another list)', () => {
    expect(movesArea(scroller, scroller)).toBe(false);
    expect(movesArea(beside as unknown as EventTarget, scroller)).toBe(false);
  });
});
