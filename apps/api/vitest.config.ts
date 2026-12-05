import { defineConfig } from 'vitest/config';

/**
 * Valid environment of the API for the tests (`src/env.ts` checks it when a module of the API loads); the database
 * given here is never reached.
 */
export const TEST_ENV = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://test:test@localhost:5432/test',
  APP_URL: 'http://localhost:5173',
  SMTP_HOST: 'localhost',
  SMTP_PORT: '1025',
  MAIL_FROM: 'Ordo <test@ordo.local>',
  /** Test key only (32 bytes of 1): the mail passwords saved by the tests are encrypted with it. */
  MAIL_ENCRYPTION_KEY: 'AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE=',
};

/** Unit tests of the API that need no database. */
export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    env: TEST_ENV,
  },
});
