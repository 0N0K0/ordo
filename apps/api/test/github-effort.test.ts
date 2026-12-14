import { describe, expect, it } from 'vitest';
import { pulledEffort } from '../src/services/github/sync';

// The effort read on GitHub is kept to 5 decimals, as every effort of Ordo: the task and the last-sync snapshot hold
// the same number, so it is never written back at each sync (`docs/business-rules/cross-cutting/github.md`).

describe('effort tiré de GitHub', () => {
  it('is rounded to 5 decimals; an empty field gives none', () => {
    expect(pulledEffort(1.234567)).toBe(1.23457);
    expect(pulledEffort(3)).toBe(3);
    expect(pulledEffort(null)).toBeNull();
    expect(pulledEffort('3')).toBeNull();
  });
});
