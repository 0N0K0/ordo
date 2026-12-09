import { fileName } from '@ordo/shared';

/**
 * Blob of a base64 data URL.
 * @param {string} dataUrl Data URL.
 * @returns {Blob} Blob.
 */
function dataUrlBlob(dataUrl: string): Blob {
  const [header, data] = dataUrl.split(',');
  const bytes = Uint8Array.from(atob(data), (char) => char.charCodeAt(0));
  return new Blob([bytes], { type: /^data:([^;]+)/.exec(header)?.[1] ?? 'application/octet-stream' });
}

/**
 * Saves a file in the browser.
 * @param {Blob | string} content Content: a blob, or a data URL (an image…).
 * @param {string} filename File name.
 * @returns {void}
 */
export function download(content: Blob | string, filename: string): void {
  // Large data URLs are not reliably downloaded: always through a blob.
  const blob = typeof content === 'string' ? dataUrlBlob(content) : content;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export { fileName };

/**
 * Downloads lines as CSV, for spreadsheets set in French: semicolons, decimal commas, UTF-8 with BOM, texts quoted.
 * @param {(string | number | null)[][]} lines Lines, the header first.
 * @param {string} title File title.
 * @returns {void}
 */
export function downloadCsv(lines: (string | number | null)[][], title: string): void {
  const cell = (value: string | number | null) => (value === null ? '' : typeof value === 'number' ? String(value).replace('.', ',') : `"${value.replace(/"/g, '""')}"`);
  download(new Blob(['﻿', lines.map((line) => line.map(cell).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' }), fileName(title, 'csv'));
}
