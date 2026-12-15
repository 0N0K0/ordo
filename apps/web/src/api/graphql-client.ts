import type { TypedDocumentString } from '../graphql/graphql';
import { apiFetch } from './api-fetch';

const ENDPOINT = '/api/graphql';

/**
 * Longest wait of an operation without files (2 minutes): past it, it fails (« Le serveur ne répond pas… »), so that a
 * save never waits for ever (the saves of a queue after it, the loads a change shown at once hides: `HOLD_MS`). A sending
 * of files has no limit (a large file on a slow line), nor an operation that may take longer (`executeLong`: an import,
 * a synchronization with GitHub, mails sent, a merge, a workspace deleted).
 */
export const REQUEST_TIMEOUT_MS = 120_000;

/** Code of an operation the server did not answer in time (`REQUEST_TIMEOUT_MS`). */
export const TIMEOUT_CODE = 'TIMEOUT';

/** Message of a reading the server did not answer in time (`REQUEST_TIMEOUT_MS`). */
export const REQUEST_TIMEOUT_MESSAGE = 'Le serveur ne répond pas : réessayez.';

/**
 * Message of a change the server did not answer in time: it may have been saved all the same (the data shown is read
 * again, never put back as before).
 */
export const SAVE_TIMEOUT_MESSAGE = 'Le serveur ne répond pas : la modification a peut-être été enregistrée, vérifiez.';

/** Workspace this tab shows: its requests stay in it, even when another tab switches (the cookie is shared). */
let workspaceId: string | null = null;

/**
 * Pins the requests of this tab to a workspace.
 * @param {string | null} id Workspace, or null to follow the cookie.
 * @returns {void}
 */
export function pinWorkspace(id: string | null): void {
  workspaceId = id;
}

/** Reads the extensions of the answers (what the API tells besides their data: the automations of the tasks applied…). */
type ExtensionsListener = (extensions: Record<string, unknown>) => void;

const extensionListeners = new Set<ExtensionsListener>();

/**
 * Follows the extensions of every answer of the API that has some (the automations of the tasks applied by a change).
 * @param {ExtensionsListener} listener Reads the extensions of an answer.
 * @returns {() => void} Stops following.
 */
export function onResponseExtensions(listener: ExtensionsListener): () => void {
  extensionListeners.add(listener);
  return () => {
    extensionListeners.delete(listener);
  };
}

interface GraphQLErrorPayload {
  message: string;
  extensions?: { code?: string; fields?: Record<string, string> } & Record<string, unknown>;
}

/** Error returned by the API, with its code and per-field messages. */
export class GraphQLRequestError extends Error {
  readonly code: string;
  readonly fields: Record<string, string>;
  /** Other extensions of the error (`lost` of CONFIRMATION_REQUIRED…). */
  readonly extensions: Record<string, unknown>;

  /**
   * @param {GraphQLErrorPayload} payload First error of the GraphQL response.
   */
  constructor(payload: GraphQLErrorPayload) {
    super(payload.message);
    this.name = 'GraphQLRequestError';
    this.code = payload.extensions?.code ?? 'INTERNAL_SERVER_ERROR';
    this.fields = payload.extensions?.fields ?? {};
    this.extensions = payload.extensions ?? {};
  }
}

/**
 * Replaces every File in the variables by null and collects their paths
 * (GraphQL multipart request spec).
 * @param {unknown} value Variables, or a nested value.
 * @param {string} path Path of `value` from the operation root.
 * @param {Map<File, string[]>} files Collected files with their paths.
 * @returns {unknown} Value with files replaced by null.
 */
function extractFiles(value: unknown, path: string, files: Map<File, string[]>): unknown {
  if (value instanceof File) {
    files.set(value, [...(files.get(value) ?? []), path]);
    return null;
  }
  if (Array.isArray(value)) return value.map((item, index) => extractFiles(item, `${path}.${index}`, files));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, extractFiles(item, `${path}.${key}`, files)]));
  }
  return value;
}

/**
 * Builds the request body: JSON, or multipart when the variables hold files.
 * @param {string} query Operation source.
 * @param {unknown} variables Operation variables.
 * @returns {{ body: BodyInit, headers: Record<string, string> }} Body and headers to send.
 */
function buildBody(query: string, variables: unknown): { body: BodyInit; headers: Record<string, string> } {
  const files = new Map<File, string[]>();
  const cleanVariables = extractFiles(variables, 'variables', files);
  const operations = JSON.stringify({ query, variables: cleanVariables });

  if (files.size === 0) {
    return { body: operations, headers: { 'content-type': 'application/json' } };
  }

  const form = new FormData();
  form.append('operations', operations);
  const entries = [...files.entries()];
  form.append('map', JSON.stringify(Object.fromEntries(entries.map(([, paths], index) => [index, paths]))));
  entries.forEach(([file], index) => form.append(String(index), file, file.name));
  // The browser sets the multipart content-type with its boundary.
  return { body: form, headers: {} };
}

/**
 * Runs a typed GraphQL operation against the API (session cookie included), in the workspace of this tab.
 * Variables containing File objects are sent as a multipart request.
 * @param {TypedDocumentString<TResult, TVariables>} document Operation generated by codegen.
 * @param {TVariables} [variables] Operation variables. Optional when the operation has none.
 * @returns {Promise<TResult>} Operation data.
 */
export function execute<TResult, TVariables>(document: TypedDocumentString<TResult, TVariables>, ...[variables]: TVariables extends Record<string, never> ? [] : [TVariables]): Promise<TResult> {
  return request(workspaceId, document.toString(), variables);
}

/**
 * Runs a typed GraphQL operation that may take longer than `REQUEST_TIMEOUT_MS` (an import, a synchronization with
 * GitHub, mails sent, a merge, a workspace deleted), as `execute` but waiting for its answer without limit.
 * @param {TypedDocumentString<TResult, TVariables>} document Operation generated by codegen.
 * @param {TVariables} [variables] Operation variables. Optional when the operation has none.
 * @returns {Promise<TResult>} Operation data.
 */
export function executeLong<TResult, TVariables>(document: TypedDocumentString<TResult, TVariables>, ...[variables]: TVariables extends Record<string, never> ? [] : [TVariables]): Promise<TResult> {
  return request(workspaceId, document.toString(), variables, false);
}

/**
 * Runs a typed GraphQL operation in another workspace than the one of this tab (its notifications).
 * @param {string} workspace Workspace.
 * @param {TypedDocumentString<TResult, TVariables>} document Operation generated by codegen.
 * @param {TVariables} [variables] Operation variables. Optional when the operation has none.
 * @returns {Promise<TResult>} Operation data.
 */
export function executeIn<TResult, TVariables>(
  workspace: string,
  document: TypedDocumentString<TResult, TVariables>,
  ...[variables]: TVariables extends Record<string, never> ? [] : [TVariables]
): Promise<TResult> {
  return request(workspace, document.toString(), variables);
}

/**
 * Sends an operation to the API; without files and unless told, it fails once `REQUEST_TIMEOUT_MS` passed without its
 * whole answer (`TIMEOUT_CODE`: a reading « réessayez », a change « peut-être enregistrée »).
 * @param {string | null} workspace Workspace it runs in; null follows the cookie.
 * @param {string} query Operation source.
 * @param {unknown} variables Operation variables.
 * @param {boolean} [timed] Fails past `REQUEST_TIMEOUT_MS`. Optional. Default = true (files sent: never).
 * @returns {Promise<TResult>} Operation data.
 */
async function request<TResult>(workspace: string | null, query: string, variables: unknown, timed = true): Promise<TResult> {
  const { body, headers } = buildBody(query, variables);
  // Files sent: no limit (a large file on a slow line).
  const limit = timed && typeof body === 'string' ? new AbortController() : null;
  let timedOut = false;
  const timer = limit
    ? setTimeout(() => {
        timedOut = true;
        limit.abort();
      }, REQUEST_TIMEOUT_MS)
    : undefined;
  try {
    return await answerOf<TResult>(workspace, body, headers, limit?.signal);
  } catch (error) {
    if (!timedOut) throw error;
    const change = /^\s*mutation\b/.test(query);
    throw new GraphQLRequestError({ message: change ? SAVE_TIMEOUT_MESSAGE : REQUEST_TIMEOUT_MESSAGE, extensions: { code: TIMEOUT_CODE } });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Sends an operation to the API and reads its answer.
 * @param {string | null} workspace Workspace it runs in; null follows the cookie.
 * @param {BodyInit} body Body of the request.
 * @param {Record<string, string>} headers Headers of the body.
 * @param {AbortSignal} [signal] Stops the request and the reading of its answer. Optional.
 * @returns {Promise<TResult>} Operation data.
 */
async function answerOf<TResult>(workspace: string | null, body: BodyInit, headers: Record<string, string>, signal?: AbortSignal): Promise<TResult> {
  let response: Response;
  try {
    response = await apiFetch(ENDPOINT, {
      method: 'POST',
      headers: { ...headers, accept: 'application/json', ...(workspace ? { 'x-ordo-workspace': workspace } : {}) },
      body,
      signal,
    });
  } catch {
    throw new GraphQLRequestError({ message: 'Le serveur est injoignable.', extensions: { code: 'NETWORK_ERROR' } });
  }

  const json = (await response.json().catch(() => null)) as { data?: TResult; errors?: GraphQLErrorPayload[]; extensions?: Record<string, unknown> } | null;
  const extensions = json?.extensions;
  if (extensions) extensionListeners.forEach((listener) => listener(extensions));
  if (json?.errors?.length) throw new GraphQLRequestError(json.errors[0]);
  if (!response.ok || !json?.data) {
    throw new GraphQLRequestError({ message: 'Une erreur inattendue est survenue.' });
  }
  return json.data;
}
