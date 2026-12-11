import { firstIssue } from '@ordo/shared';
import { describe, expect, it, vi } from 'vitest';
import { tablePdf, tablePdfSchema } from '../src/services/core/table-pdf';

/** What the PDF of the table is drawn with, in order: fonts chosen, texts written, pages added. */
const drawn = vi.hoisted((): string[] => []);

vi.mock('../src/services/core/pdf-report', async (importOriginal) => {
  const original = await importOriginal<typeof import('../src/services/core/pdf-report')>();
  return {
    ...original,
    /**
     * The report of the app, its drawing recorded.
     * @param {Parameters<typeof original.startReport>[0]} options Options.
     * @returns {ReturnType<typeof original.startReport>} Report.
     */
    startReport: (options: Parameters<typeof original.startReport>[0]) => {
      const report = original.startReport(options);
      const { doc } = report;
      const font = doc.font.bind(doc);
      const text = doc.text.bind(doc);
      const addPage = doc.addPage.bind(doc);
      doc.font = ((name: string) => {
        drawn.push(`font:${name}`);
        return font(name);
      }) as typeof doc.font;
      doc.text = ((value: string, ...rest: unknown[]) => {
        drawn.push(`text:${value}`);
        return (text as (...args: unknown[]) => typeof doc)(value, ...rest);
      }) as typeof doc.text;
      doc.addPage = ((...args: unknown[]) => {
        drawn.push('page');
        return (addPage as (...args: unknown[]) => typeof doc)(...args);
      }) as typeof doc.addPage;
      return report;
    },
  };
});


/** Issuer of the report, without logo. */
const ISSUER = async () => ({ name: 'Onoko', logo: null });

/**
 * Last font chosen before a text was written.
 * @param {string} text Text.
 * @returns {string | undefined} Font.
 */
function fontOf(text: string): string | undefined {
  const at = drawn.indexOf(`text:${text}`);
  return drawn
    .slice(0, at)
    .reverse()
    .find((step) => step.startsWith('font:'))
    ?.slice('font:'.length);
}

describe('tablePdf: rows of totals', () => {
  it('a total row in bold after a page break (and its repeated header), the rows of data in regular', async () => {
    drawn.length = 0;
    const rows = [
      ...Array.from({ length: 60 }, (_, index) => ({ kind: 'row' as const, depth: 1, cells: [`Ligne ${index}`, '1,00 €'] })),
      { kind: 'total' as const, depth: 0, cells: ['Total — Courses', 'Somme 60,00 €'] },
      { kind: 'row' as const, depth: 0, cells: ['Après', '2,00 €'] },
    ];
    const { content } = await tablePdf({ title: 'Achats', columns: ['Libellé', 'Montant'], rows, align: ['left', 'right'] }, ISSUER);
    expect(content.subarray(0, 4).toString()).toBe('%PDF');
    expect(drawn).toContain('page');
    expect(fontOf('Total — Courses')).toBe('bold');
    expect(fontOf('Somme 60,00 €')).toBe('bold');
    expect(fontOf('Ligne 59')).toBe('regular');
    expect(fontOf('Après')).toBe('regular');
  });

  it('at most 10 000 lines printed, headings and totals of groups counted', () => {
    const lines = Array.from({ length: 9_998 }, () => ({ kind: 'row' as const, cells: ['x'] }));
    const grouped = [{ kind: 'group' as const, cells: ['g'] }, ...lines, { kind: 'total' as const, cells: ['Total'] }];
    expect(firstIssue(tablePdfSchema, { title: 'T', columns: ['A'], rows: grouped })).toBeNull();
    expect(firstIssue(tablePdfSchema, { title: 'T', columns: ['A'], rows: [...grouped, { kind: 'total', cells: ['Total'] }] })).toBe('Le tableau dépasse 10 000 lignes.');
  });
});
