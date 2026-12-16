import { defineConfig } from 'vitest/config';

/**
 * Unit tests of the pure logic of the app (no browser, no page rendered), run twice as those of the shared code: in a
 * zone behind Paris and in one ahead of it, so that a day or a time read in the zone of the machine (instead of Paris)
 * fails. The rendering tests of hooks and components (`test/render/`, Testing Library) run once, in a simulated page
 * (jsdom).
 */
export default defineConfig({
  test: {
    projects: [
      ...['America/New_York', 'Asia/Tokyo'].map((zone) => ({
        extends: true,
        test: { name: zone, include: ['test/**/*.test.ts'], exclude: ['test/render/**'], environment: 'node', env: { TZ: zone } },
      })),
      {
        extends: true,
        test: { name: 'render', include: ['test/render/**/*.test.tsx'], environment: 'jsdom', setupFiles: ['test/render/setup.ts'], env: { TZ: 'America/New_York' } },
      },
    ],
  },
});
