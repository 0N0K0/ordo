import { afterAll, afterEach, vi } from 'vitest';
import { env } from '../src/env';
import { prisma } from '../src/db';
import { assertLocalDatabase } from '../prisma/fixtures/local-database';

// Before any write: the database of this machine only.
assertLocalDatabase(env.DATABASE_URL);

afterEach(() => {
  vi.useRealTimers();
});

afterAll(async () => {
  await prisma.$disconnect();
});
