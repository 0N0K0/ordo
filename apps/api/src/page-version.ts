import { PAGE_VERSION_HEADER, STALE_PAGE_CODE } from '@ordo/shared';
import type { RequestHandler } from 'express';
import { getOperationAST, Kind, type GraphQLError, type OperationDefinitionNode } from 'graphql';
import type { Plugin, YogaInitialContext } from 'graphql-yoga';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { clientError } from './graphql/errors';
import { sendServiceError } from './routes/http';

/** Refusal of a write from a page built before the version deployed. */
export const STALE_PAGE_MESSAGE = 'Cette page date d’avant une mise à jour : rechargez-la.';

/** File of the web build naming its version (`{ "version": "…" }`), written by its build (apps/web/vite.config.ts). */
const VERSION_FILE = 'version.json';

/**
 * Version of the web app deployed with the API: the one its build wrote in its folder, read once when the API starts.
 * @param {string} webRoot Folder of the web build (apps/web/dist).
 * @returns {string | null} Version, or null when the build names none (nothing is checked then).
 */
export function deployedPageVersion(webRoot: string): string | null {
  try {
    const { version } = JSON.parse(readFileSync(join(webRoot, VERSION_FILE), 'utf8')) as { version?: unknown };
    if (typeof version === 'string' && version) return version;
  } catch {
    // No file, or not readable: told below.
  }
  console.warn(`No version in ${join(webRoot, VERSION_FILE)}: the version of the pages is not checked.`);
  return null;
}

/**
 * Refusal of a write whose page is not of the version deployed (an absent version too: a page built before the
 * versions were sent); none when the API knows no version (development, a build without its version file).
 * @param {string | null} current Version deployed, or null.
 * @param {string | null | undefined} sent Version the page sent.
 * @returns {GraphQLError | null} STALE_PAGE error, or null when the write may go on.
 */
export function stalePageRefusal(current: string | null, sent: string | null | undefined): GraphQLError | null {
  return current === null || sent === current ? null : clientError(STALE_PAGE_CODE, STALE_PAGE_MESSAGE);
}

/**
 * Middleware refusing the writes of the HTTP routes (any method but GET and HEAD) from a page of another version
 * (`stalePageRefusal`, answered by `sendServiceError`). The GraphQL endpoint is left to `pageVersionPlugin`: its reads
 * are sent by POST too.
 * @param {string | null} current Version deployed, or null (nothing checked).
 * @param {string} graphqlEndpoint Path of the GraphQL endpoint.
 * @returns {RequestHandler} Middleware.
 */
export function pageVersionRequired(current: string | null, graphqlEndpoint: string): RequestHandler {
  return (req, res, next) => {
    const read = req.method === 'GET' || req.method === 'HEAD' || `${req.baseUrl}${req.path}` === graphqlEndpoint;
    const refusal = read ? null : stalePageRefusal(current, req.get(PAGE_VERSION_HEADER));
    if (refusal) sendServiceError(res, refusal, 'Page ancienne.');
    else next();
  };
}

/** Mutations a page of another version may still send: signing in and out change no data. */
const SESSION_MUTATIONS = new Set(['login', 'logout']);

/**
 * Whether an operation writes data: a mutation, unless all its fields only sign in or out.
 * @param {OperationDefinitionNode | null | undefined} operation Operation.
 * @returns {boolean} True for a write checked against the version.
 */
function writesData(operation: OperationDefinitionNode | null | undefined): boolean {
  if (operation?.operation !== 'mutation') return false;
  return !operation.selectionSet.selections.every((selection) => selection.kind === Kind.FIELD && SESSION_MUTATIONS.has(selection.name.value));
}

/**
 * Yoga plugin refusing the mutations from a page of another version (`stalePageRefusal`); queries, signing in and
 * signing out go on.
 * @param {string | null} current Version deployed, or null (nothing checked).
 * @returns {Plugin} Plugin.
 */
export function pageVersionPlugin(current: string | null): Plugin {
  return {
    /**
     * Stops a mutation from a page of another version, with its refusal as the answer.
     * @param {object} payload Execute payload.
     * @returns {void}
     */
    onExecute({ args, setResultAndStopExecution }) {
      if (!writesData(getOperationAST(args.document, args.operationName))) return;
      const { request } = args.contextValue as YogaInitialContext;
      const refusal = stalePageRefusal(current, request.headers.get(PAGE_VERSION_HEADER));
      if (refusal) setResultAndStopExecution({ errors: [refusal] });
    },
  };
}
