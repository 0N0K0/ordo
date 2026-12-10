import type { Request, Response } from 'express';
import { getSession, type SessionInfo } from '../services/account/sessions';
import { unauthenticated } from './errors';
import { hasWorkspace, runInWorkspace, type WorkspaceScope } from '../workspace-context';

export interface ServerContext {
  req: Request;
  res: Response;
}

export interface Context extends ServerContext {
  /** Current session, or null when not logged in. */
  session: SessionInfo | null;
  /**
   * Workspace the request entered while it ran, when it started outside any (the first login of an app without
   * workspace, `login`); null otherwise. Its fields are resolved in it (`inRequestWorkspace`).
   */
  enteredWorkspace: WorkspaceScope | null;
}

/**
 * Builds the GraphQL context for each request.
 * @param {ServerContext} serverContext Express request and response provided by Yoga.
 * @returns {Promise<Context>} Context holding the current session.
 */
export async function createContext({ req, res }: ServerContext): Promise<Context> {
  return { req, res, session: await getSession(req, res), enteredWorkspace: null };
}

/**
 * Returns the current session or throws UNAUTHENTICATED.
 * @param {Context} ctx GraphQL context.
 * @returns {SessionInfo} Current session.
 */
export function signedInSession(ctx: Context): SessionInfo {
  if (!ctx.session) throw unauthenticated();
  return ctx.session;
}

/**
 * Runs a piece of work in the workspace of the request: the one it started in, else the one it entered while it ran
 * (`enteredWorkspace`), else outside any.
 * @template T
 * @param {Context} ctx GraphQL context.
 * @param {() => T} work Work.
 * @returns {T} What it returns.
 */
export function inRequestWorkspace<T>(ctx: Context, work: () => T): T {
  return !hasWorkspace() && ctx.enteredWorkspace ? runInWorkspace(ctx.enteredWorkspace, work) : work();
}
