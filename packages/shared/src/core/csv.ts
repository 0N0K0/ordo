/** Reading of CSV files (bank statements, tables of tasks). */

/** Encodings a CSV file is read in: UTF-8, or Windows-1252 (the usual encoding of French exports). */
export const FILE_ENCODINGS = ['utf-8', 'windows-1252'] as const;
export type FileEncoding = (typeof FILE_ENCODINGS)[number];

/** A row of a CSV text, with its line in a spreadsheet (from 1; a row whose cells hold line breaks is one line). */
export interface CsvRow {
  line: number;
  cells: string[];
}

/**
 * Rows of a CSV text, each with its line in a spreadsheet, empty lines counted: quoted cells may hold separators,
 * line breaks and doubled quotes; a byte order mark (BOM) at its start is left out; empty lines are left out.
 * @param {string} text CSV text.
 * @param {string} separator Cell separator.
 * @returns {CsvRow[]} Rows.
 */
export function parseCsvRows(text: string, separator: string): CsvRow[] {
  const rows: string[][] = [];
  const csv = text.replace(/^\uFEFF/, '');
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let index = 0; index < csv.length; index += 1) {
    const char = csv[index];
    if (quoted) {
      if (char === '"' && csv[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"' && cell === '') quoted = true;
    else if (char === separator) {
      row.push(cell);
      cell = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && csv[index + 1] === '\n') index += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += char;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.map((cells, index) => ({ line: index + 1, cells })).filter((row) => row.cells.some((value) => value.trim() !== ''));
}

/**
 * Cells of a CSV text (`parseCsvRows` without their lines).
 * @param {string} text CSV text.
 * @param {string} separator Cell separator.
 * @returns {string[][]} Rows of cells.
 */
export function parseCsv(text: string, separator: string): string[][] {
  return parseCsvRows(text, separator).map((row) => row.cells);
}
