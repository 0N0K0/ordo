import { postExport } from '../../../api/exports';
import { fileName } from '../../../lib/download';
import type { PdfItem } from '../lib/calendar-pdf';

/**
 * Downloads the PDF of a calendar view.
 * @param {object} view View: title, kind, first and last days, today and its items.
 * @param {string} view.title Title (the period), in the header of the page and the name of the file.
 * @param {'month' | 'week' | 'day'} view.view Kind.
 * @param {string} view.from First day shown.
 * @param {string} view.to Last day shown.
 * @param {string} view.today Today in Paris.
 * @param {PdfItem[]} view.items Items.
 * @returns {Promise<void>}
 */
export async function downloadCalendarPdf(view: { title: string; view: 'month' | 'week' | 'day'; from: string; to: string; today: string; items: PdfItem[] }): Promise<void> {
  await postExport('/api/exports/calendar.pdf', view, fileName(`Agenda — ${view.title}`, 'pdf'), 'Export PDF impossible.');
}

/**
 * Downloads the PDF of the typical weeks of a period: a page per typical week, a week from Monday to Sunday without
 * dates, with its créneaux and éphémérides.
 * @param {object} weeks Period and typical weeks.
 * @param {string} weeks.title Period, in the header of the pages and the name of the file.
 * @param {{ name: string, monday: string, items: PdfItem[] }[]} weeks.weeks Each typical week: its name, the Monday
 * of its first week and its items that week.
 * @returns {Promise<void>}
 */
export async function downloadTypicalWeeksPdf(weeks: { title: string; weeks: { name: string; monday: string; items: PdfItem[] }[] }): Promise<void> {
  await postExport('/api/exports/typical-weeks.pdf', weeks, fileName(`Semaines types — ${weeks.title}`, 'pdf'), 'Export PDF impossible.');
}
