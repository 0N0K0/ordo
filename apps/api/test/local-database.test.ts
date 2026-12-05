import { describe, expect, it } from 'vitest';
import { assertLocalDatabase, databaseHosts } from '../prisma/fixtures/local-database';

// The fixtures and the integration tests empty and fill their database: only one of this machine, never the staging's
// nor the production's, read as the database client reads its URL.
describe('assertLocalDatabase', () => {
  it('accepts a database of this machine', () => {
    for (const url of [
      'postgresql://ordo:ordo@localhost:5432/ordo',
      'postgresql://ordo:ordo@127.0.0.1:5433/ordo',
      'postgresql://ordo:ordo@[::1]:5432/ordo',
      'postgresql://ordo:ordo@localhost/ordo?host=/var/run/postgresql',
      'socket:/var/run/postgresql?db=ordo',
    ]) {
      expect(() => assertLocalDatabase(url), url).not.toThrow();
    }
  });

  it('refuses any other host', () => {
    for (const url of [
      'postgresql://ordo:secret@db.o2switch.net:5432/ordo',
      'postgresql://ordo:secret@localhost.example.com:5432/ordo',
      // The client takes the host of the query over the one of the URL.
      'postgresql://ordo:secret@localhost:5432/ordo?host=db.o2switch.net',
      'postgresql://ordo:secret@localhost:5432/ordo?hostaddr=203.0.113.5',
      'postgresql://ordo:secret@localhost:5432/ordo?host=localhost,db.o2switch.net',
    ]) {
      expect(() => assertLocalDatabase(url), url).toThrow('n’est pas sur cette machine');
    }
  });

  it('reads the host of the query as the client does', () => {
    expect(databaseHosts('postgresql://ordo@localhost:5432/ordo?host=db.o2switch.net')).toEqual(['db.o2switch.net']);
  });

  it('reads PGHOST and PGHOSTADDR when the URL gives no host, as the client does', () => {
    expect(databaseHosts('postgresql:///ordo', { PGHOST: 'db.o2switch.net' })).toEqual(['db.o2switch.net']);
    expect(databaseHosts('postgresql://ordo:secret@/ordo', { PGHOSTADDR: '203.0.113.7' })).toEqual(['203.0.113.7']);
    expect(databaseHosts('postgresql:///ordo', {})).toEqual(['localhost']);
    expect(databaseHosts('postgresql://ordo@localhost/ordo', { PGHOST: 'db.o2switch.net' })).toEqual(['localhost']);
  });
});
