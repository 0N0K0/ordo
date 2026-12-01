import { defineConfig } from 'vitest/config';

/**
 * Unit tests of the pure logic of the app (no browser, no page rendered), run twice as those of the shared code: in a
 * zone behind Paris and in one ahead of it, so that a day or a time read in the zone of the machine (instead of Paris)
 * fails.
 */
export default defineConfig({
  test: {
    projects: ['America/New_York', 'Asia/Tokyo'].map((zone) => ({
      extends: true,
      test: { name: zone, include: ['test/**/*.test.ts'], environment: 'node', env: { TZ: zone } },
    })),
  },
});
