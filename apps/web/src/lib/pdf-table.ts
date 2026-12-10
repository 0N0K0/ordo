/** Row of a PDF table: a heading of a group, or a row of cells, indented by its depth. */
export interface PdfTableRow {
  kind: 'group' | 'row';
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
