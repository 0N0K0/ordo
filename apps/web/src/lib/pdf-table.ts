/** Row of a PDF table: a heading of a group (indented by its depth), a row of cells, or the totals of a group or of the table (bold, shaded). */
export interface PdfTableRow {
  kind: 'group' | 'row' | 'total';
  depth: number;
  cells: string[];
}

/** Table the API lays out as a PDF (`postTablePdf`): its title, its rows, each column aligned. */
export interface PdfTable {
  title: string;
  subtitle?: string;
  columns: string[];
  rows: PdfTableRow[];
  align: ('left' | 'right')[];
}
