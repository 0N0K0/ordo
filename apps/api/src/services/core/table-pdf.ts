import { sumOf } from '@ordo/shared';
import { PDF_TABLE, PDF_TEXT, type PdfDoc, PRINTED_CELL_MAX, PRINTED_LABEL_MAX, REPORT_MARGIN, reportHeadingSchema, type ReportFile, type ReportIssuer, startReport, writeHeading } from './pdf-report';
import { z } from 'zod';
import { parseInput } from '../../graphql/errors';

/** Table printed as a PDF: the rows and columns the user sees, already formatted. */
export const tablePdfSchema = reportHeadingSchema.extend({
  columns: z.array(z.string().max(PRINTED_LABEL_MAX)).min(1).max(30),
  rows: z
    .array(
      z.object({
        /** Group heading, task (square marker), event (dot), plain row of data, or totals of a group or of the table. */
        kind: z.enum(['group', 'task', 'event', 'row', 'total']),
        depth: z.number().int().min(0).max(20).default(0),
        cells: z.array(z.string().max(PRINTED_CELL_MAX)).max(30),
      }),
    )
    // Every line printed counts: rows of data, headings and totals of groups, total of the table.
    .max(10_000, 'Le tableau dépasse 10 000 lignes.'),
  /** Alignment of each column (numbers to the right); left when omitted. */
  align: z
    .array(z.enum(['left', 'right']))
    .max(30)
    .default([]),
});
type TablePdfInput = z.input<typeof tablePdfSchema>;

const COLORS = { ...PDF_TEXT, ...PDF_TABLE, task: '#2f9e44', event: '#1c7ed6' };
const PAD = 4;
const FONT_SIZE = 8;
const INDENT = 10;
/** Room for the marker of the first cell (task or event). */
const MARKER = 10;
/** Widest a column grows to fit its longest text before wrapping it (the first one, the title, more). */
const MAX_NATURAL = { first: 340, other: 170 };

/**
 * Column widths fitting the page: each column at least as wide as its longest word, at most its longest text
 * (capped); the room left is shared in proportion, and narrow pages shrink the wide columns first.
 * @param {PdfDoc} doc PDF document (fonts registered).
 * @param {z.infer<typeof tablePdfSchema>} table Table.
 * @param {number} pageWidth Width to fill.
 * @returns {number[]} Widths.
 */
function columnWidths(doc: PdfDoc, table: z.infer<typeof tablePdfSchema>, pageWidth: number): number[] {
  const measure = (text: string, bold: boolean) =>
    doc
      .font(bold ? 'bold' : 'regular')
      .fontSize(FONT_SIZE)
      .widthOfString(text);
  const columns = table.columns.map((label, index) => {
    const marked = table.rows.some((row) => row.kind === 'task' || row.kind === 'event');
    const extra = 2 * PAD + (index === 0 ? (marked ? MARKER : 0) + INDENT * Math.max(0, ...table.rows.map((row) => row.depth)) : 0);
    const texts = table.rows.filter((row) => row.kind !== 'group').map((row) => row.cells[index] ?? '');
    const words = [...label.split(/\s+/).map((word) => measure(word, true)), ...texts.flatMap((text) => text.split(/\s+/).map((word) => measure(word, false)))];
    const minimum = Math.max(24, ...words) + extra;
    const natural = Math.max(minimum, Math.min(index === 0 ? MAX_NATURAL.first : MAX_NATURAL.other, Math.max(measure(label, true), ...texts.map((text) => measure(text, false)))) + extra);
    return { minimum, natural };
  });
  const naturalSum = sumOf(columns, (column) => column.natural);
  if (naturalSum <= pageWidth) return columns.map((column) => (column.natural / naturalSum) * pageWidth);
  const minimumSum = sumOf(columns, (column) => column.minimum);
  if (minimumSum >= pageWidth) return columns.map((column) => (column.minimum / minimumSum) * pageWidth);
  // Between the two: every column keeps its minimum, the rest goes in proportion of what each would like.
  const ratio = (pageWidth - minimumSum) / (naturalSum - minimumSum);
  return columns.map((column) => column.minimum + (column.natural - column.minimum) * ratio);
}

/**
 * PDF (A4 landscape) of a table: title, subtitle, header repeated on each page, group rows (indented by level), tasks
 * with a square marker and events with a round one in the first column, indented by level, plain rows of data, or
 * rows of totals in bold on a shaded band (columns aligned as asked); in the template shared by every export (logo,
 * date, page numbers).
 * @param {TablePdfInput} input Table.
 * @param {() => Promise<ReportIssuer>} issuer Reads the issuer of the report (`reportIssuer` of the company), once the table is checked.
 * @returns {Promise<ReportFile>} PDF and its file name.
 */
export async function tablePdf(input: TablePdfInput, issuer: () => Promise<ReportIssuer>): Promise<ReportFile> {
  const table = parseInput(tablePdfSchema, input);
  const { doc, top, finish } = startReport({ title: table.title, issuer: await issuer() });

  const pageWidth = doc.page.width - 2 * REPORT_MARGIN;
  const widths = columnWidths(doc, table, pageWidth);
  const xs = widths.map((_, index) => REPORT_MARGIN + sumOf(widths.slice(0, index), (width) => width));
  const bottom = () => doc.page.height - doc.page.margins.bottom;
  let y = top;

  y = writeHeading(doc, table, { x: REPORT_MARGIN, y, width: pageWidth }) + 8;

  /**
   * Header row (column labels).
   * @returns {void}
   */
  const header = () => {
    doc.font('bold').fontSize(FONT_SIZE);
    const height = Math.max(...table.columns.map((label, index) => doc.heightOfString(label, { width: widths[index] - 2 * PAD }))) + 2 * PAD;
    doc.rect(REPORT_MARGIN, y, pageWidth, height).fill(COLORS.fill);
    doc.fillColor(COLORS.text);
    table.columns.forEach((label, index) => doc.text(label, xs[index] + PAD, y + PAD, { width: widths[index] - 2 * PAD, align: table.align[index] ?? 'left' }));
    y += height;
  };

  /**
   * Starts a new page when a row of that height does not fit.
   * @param {number} height Row height.
   * @returns {void}
   */
  const ensure = (height: number) => {
    if (y + height <= bottom()) return;
    doc.addPage();
    y = top;
    header();
  };

  header();
  for (const row of table.rows) {
    if (row.kind === 'group') {
      doc.font('bold').fontSize(FONT_SIZE + 0.5);
      const label = row.cells[0] ?? '';
      const height = doc.heightOfString(label, { width: pageWidth - 2 * PAD - row.depth * INDENT }) + 2 * PAD;
      ensure(height + 14);
      doc.rect(REPORT_MARGIN, y, pageWidth, height).fill(COLORS.group);
      doc.fillColor(COLORS.text).text(label, REPORT_MARGIN + PAD + row.depth * INDENT, y + PAD, { width: pageWidth - 2 * PAD - row.depth * INDENT });
      y += height;
      continue;
    }
    // Totals in bold, as the footers of the table.
    const font = row.kind === 'total' ? 'bold' : 'regular';
    doc.font(font).fontSize(FONT_SIZE);
    const plain = row.kind === 'row' || row.kind === 'total';
    const indent = row.depth * INDENT + (plain ? 0 : MARKER);
    const cellWidth = (index: number) => Math.max(10, widths[index] - 2 * PAD - (index === 0 ? indent : 0));
    const height = Math.max(...table.columns.map((_, index) => doc.heightOfString(row.cells[index] ?? '', { width: cellWidth(index) }))) + 2 * PAD;
    ensure(height);
    // Shaded apart from the header: the band of its group.
    if (row.kind === 'total') doc.rect(REPORT_MARGIN, y, pageWidth, height).fill(COLORS.group);
    // The header repeated on a new page leaves the bold font.
    doc.font(font).fontSize(FONT_SIZE);
    // Marker: square for a task, dot for an event.
    const markerX = REPORT_MARGIN + PAD + row.depth * INDENT;
    const markerY = y + PAD + FONT_SIZE / 2;
    if (row.kind === 'event') doc.circle(markerX + 2.5, markerY, 2.5).fill(COLORS.event);
    else if (!plain)
      doc
        .rect(markerX, markerY - 2.5, 5, 5)
        .lineWidth(0.8)
        .stroke(COLORS.task);
    doc.fillColor(COLORS.text);
    table.columns.forEach((_, index) => doc.text(row.cells[index] ?? '', xs[index] + PAD + (index === 0 ? indent : 0), y + PAD, { width: cellWidth(index), align: table.align[index] ?? 'left' }));
    y += height;
    doc
      .moveTo(REPORT_MARGIN, y)
      .lineTo(REPORT_MARGIN + pageWidth, y)
      .lineWidth(0.4)
      .strokeColor(COLORS.border)
      .stroke();
  }

  return finish();
}
