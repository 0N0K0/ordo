import { parse } from 'pg-connection-string';

/** Hosts of this machine: the fixtures and the integration tests empty and fill only a database on them. */
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);

/**
 * Hosts a database URL reaches, read as the database client reads it (`pg-connection-string`, the parser of `pg`): its
 * host, or the `host` / `hostaddr` given in its query, several when listed with commas; none given: the variables
 * `PGHOST` / `PGHOSTADDR` the client falls back on, else this machine.
 * @param {string} url Database URL.
 * @param {NodeJS.ProcessEnv} [vars] Variables the client reads. Optional. Default = those of the process.
 * @returns {string[]} Hosts (a path for a Unix socket).
 */
export function databaseHosts(url: string, vars: NodeJS.ProcessEnv = process.env): string[] {
  const config = parse(url);
  const given = [config.host, config.hostaddr].some((value) => typeof value === 'string' && value !== '');
  const hosts = (given ? [config.host, config.hostaddr] : [vars.PGHOST, vars.PGHOSTADDR])
    .filter((value): value is string => typeof value === 'string' && value !== '')
    .flatMap((value) => value.split(','))
    .map((value) => value.trim().replace(/^\[(.+)\]$/, '$1'));
  return hosts.length ? hosts : ['localhost'];
}

/**
 * Refuses a database that is not on this machine (`localhost`, `127.0.0.1`, `::1`, or a Unix socket): never the
 * staging's nor the production's. Read once the `.env` of the API is loaded (it wins over the variables).
 * @param {string} url Database URL.
 * @param {string} [what] What refuses it, in the message. Optional. Default = « Tests d’intégration ».
 * @returns {void}
 * @throws {Error} A host not on this machine.
 */
export function assertLocalDatabase(url: string, what = 'Tests d’intégration'): void {
  const outside = databaseHosts(url).filter((host) => !LOCAL_HOSTS.has(host) && !host.startsWith('/'));
  if (outside.length) throw new Error(`${what} refusés : la base « ${outside.join(', ')} » n’est pas sur cette machine (localhost ou 127.0.0.1 seulement).`);
}
