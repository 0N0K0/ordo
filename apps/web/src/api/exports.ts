import { fileName } from '@ordo/shared';
import { download } from '../lib/download';
import { apiFetch } from './api-fetch';
import { GraphQLRequestError } from './graphql-client';

/**
 * Error of a failed request: the message the API gives (as JSON or text), else the one given, with the code of the
 * error (JSON) for the error toast (`STALE_PAGE`…).
 * @param {Response} response Failed response.
 * @param {string} fallback Message without one.
 * @returns {Promise<GraphQLRequestError>} Error.
 */
async function failure(response: Response, fallback: string): Promise<GraphQLRequestError> {
  const text = await response.text().catch(() => '');
  try {
    const { error, code } = JSON.parse(text) as { error?: string; code?: string };
    return new GraphQLRequestError({ message: error || fallback, extensions: { code } });
  } catch {
    return new GraphQLRequestError({ message: text || fallback });
  }
}

/**
 * Downloads a file the API serves (an archive, a statement…), under its name.
 * @param {string} url Address.
 * @param {string} filename File name.
 * @param {string} fallback Error message when the API gives none.
 * @returns {Promise<void>}
 */
export async function fetchDownload(url: string, filename: string, fallback: string): Promise<void> {
  const response = await apiFetch(url);
  if (!response.ok) throw await failure(response, fallback);
  download(await response.blob(), filename);
}

/**
 * Downloads an export the API builds from what it is sent (a PDF of a table, of charts, of the calendar).
 * @param {string} path Address of the export.
 * @param {unknown} body What it is built from.
 * @param {string} filename File name.
 * @param {string} [fallback] Error message when the API gives none. Optional. Default = « Le PDF n’a pas pu être créé. ».
 * @returns {Promise<void>}
 */
export async function postExport(path: string, body: unknown, filename: string, fallback = 'Le PDF n’a pas pu être créé.'): Promise<void> {
  const response = await apiFetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!response.ok) throw await failure(response, fallback);
  download(await response.blob(), filename);
}

/** Row of a PDF table: a heading of a group, or a row of cells, indented by its depth. */
export interface PdfTableRow {
  kind: 'group' | 'row';
  depth: number;
  cells: string[];
}

/**
 * Downloads a table as PDF (built by the API): its title, its rows, each column aligned.
 * @param {{ title: string, subtitle?: string, columns: string[], rows: PdfTableRow[], align: ('left' | 'right')[] }} table Table.
 * @returns {Promise<void>}
 */
export function postTablePdf(table: { title: string; subtitle?: string; columns: string[]; rows: PdfTableRow[]; align: ('left' | 'right')[] }): Promise<void> {
  return postExport('/api/exports/table.pdf', table, fileName(table.title, 'pdf'));
}
