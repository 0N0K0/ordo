import { fileName } from '../../../lib/download';
import { postExport, postTablePdf } from '../../../api/exports';
import { chartPdfTable, type ChartTable } from '../lib/chart-table';

/**
 * Downloads the data of a chart as a PDF table (built by the API, `chartPdfTable`).
 * @param {ChartTable} table Table.
 * @param {string} title Title.
 * @param {string} subtitle Subtitle (what the chart shows).
 * @returns {Promise<void>}
 */
export async function downloadChartTablePdf(table: ChartTable, title: string, subtitle: string): Promise<void> {
  await postTablePdf(chartPdfTable(table, title, subtitle));
}

/**
 * Downloads charts as a PDF (laid out by the API).
 * @param {{ title: string, subtitle: string, charts: { title: string, description: string, image: string }[] }} input Charts.
 * @returns {Promise<void>}
 */
export async function downloadChartsPdf(input: { title: string; subtitle: string; charts: { title: string; description: string; image: string }[] }): Promise<void> {
  await postExport('/api/exports/charts.pdf', input, fileName(input.title, 'pdf'));
}
