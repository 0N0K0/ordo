import { defineConfig } from 'vitest/config';

/**
 * Unit tests of the API that need no database: a valid environment is given (`src/env.ts` checks it when a module of
 * the API loads), never reached.
 */
export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://test:test@localhost:5432/test',
      APP_URL: 'http://localhost:5173',
      SMTP_HOST: 'localhost',
      SMTP_PORT: '1025',
      MAIL_FROM: 'Ordo <test@ordo.local>',
      /** Test key only (32 bytes of 1): the mail passwords saved by the tests are encrypted with it. */
      MAIL_ENCRYPTION_KEY: 'AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE=',
    },
  },
});
