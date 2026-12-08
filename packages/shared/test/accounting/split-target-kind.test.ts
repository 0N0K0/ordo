import { describe, expect, it } from 'vitest';
import { splitTargetKind } from '../../src/accounting/treasury';

describe('what may take entries put into a split (`splitTargetKind`)', () => {
  it('forecasts only: an actual entry or a forecast not repeated; one actual entry among them: an actual entry only; copied: either', () => {
    expect(splitTargetKind([{ status: 'FORECAST' }, { status: 'FORECAST' }], false)).toBe('notRepeated');
    expect(splitTargetKind([{ status: 'ACTUAL' }], false)).toBe('actual');
    expect(splitTargetKind([{ status: 'ACTUAL' }, { status: 'FORECAST' }], false)).toBe('actual');
    expect(splitTargetKind([{ status: 'ACTUAL' }], true)).toBe('notRepeated');
  });
});
