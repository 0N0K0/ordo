import { describe, expect, it } from 'vitest';
import { markdownBlocks } from '../src/services/accounting/accounting-pdf';

// Markdown of a document as its PDF prints it (`markdownBlocks`): marks removed, a link with its address, a link of
// the app (a file attached, a task reference) with its text alone.

describe('markdownBlocks', () => {
  it('prints a link with its address, a link of the app with its text alone', () => {
    const [block] = markdownBlocks('Voir [le site](https://exemple.fr), [devis-signé.pdf](/api/attachments/a1/devis-signé.pdf) et [#12](?task=t1).');
    expect(block.text).toBe('Voir le site (https://exemple.fr), devis-signé.pdf et #12.');
  });

  it('removes the marks', () => {
    expect(markdownBlocks('**Livraison** _sous_ `48 h`')[0].text).toBe('Livraison sous 48 h');
  });
});
