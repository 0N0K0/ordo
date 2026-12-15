import { describe, expect, it } from 'vitest';
import { routineColor } from '../src/features/routines/lib/routine-format';

const CATEGORIES = new Map([
  ['plain', { color: null }],
  ['green', { color: '#00aa00' }],
  ['red', { color: '#aa0000' }],
]);
const PROJECTS = new Map([['ordo', { color: '#112233' }]]);

describe('routineColor: colour of a routine, in the agenda and in « Ma journée »', () => {
  it('its first category with a colour', () => {
    expect(routineColor({ categoryIds: ['plain', 'red', 'green'], projectId: 'ordo' }, CATEGORIES, PROJECTS)).toBe('#aa0000');
  });

  it('else its project', () => {
    expect(routineColor({ categoryIds: ['plain'], projectId: 'ordo' }, CATEGORIES, PROJECTS)).toBe('#112233');
  });

  it('else none (a category or a project gone: none either)', () => {
    expect(routineColor({ categoryIds: [], projectId: null }, CATEGORIES, PROJECTS)).toBeNull();
    expect(routineColor({ categoryIds: ['gone'], projectId: 'gone' }, CATEGORIES, PROJECTS)).toBeNull();
  });
});
