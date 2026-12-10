import { describe, expect, it } from 'vitest';
import { markdownBlocks, markdownText } from '../src/services/core/printed-markdown';

// Markdown of a document as its PDF and its Factur-X print it (`markdownBlocks`, `markdownText`): marks removed, a link
// with its address, a link of the app (a file attached, a task reference) with its text alone, a mention and a
// reference typed as they are, a code block with its lines.

describe('markdownBlocks', () => {
  it('prints a link with its address, a link of the app with its text alone', () => {
    const [block] = markdownBlocks('Voir [le site](https://exemple.fr), [devis-signé.pdf](/api/attachments/a1/devis-signé.pdf) et [#12](?task=t1).');
    expect(block.text).toBe('Voir le site (https://exemple.fr), devis-signé.pdf et #12.');
  });

  it('removes the marks', () => {
    expect(markdownBlocks('**Livraison** _sous_ `48 h`')[0].text).toBe('Livraison sous 48 h');
  });

  it('keeps a mention and a reference typed as text alone, a paragraph starting with « #12 » not a heading', () => {
    expect(markdownBlocks('Validé avec @ann, voir #12.')).toEqual([{ text: 'Validé avec @ann, voir #12.', heading: false, bullet: null }]);
    expect(markdownBlocks('#12 à livrer')[0]).toMatchObject({ text: '#12 à livrer', heading: false });
  });

  it('prints a code block with its lines as written, its fences and marks kept out of it, the text around it apart', () => {
    expect(markdownBlocks('Avant\n```ts\nconst a = **1**;\n\n  return a;\n```\nAprès')).toEqual([
      { text: 'Avant', heading: false, bullet: null },
      { text: 'const a = **1**;\n\n  return a;', heading: false, bullet: null, indent: 1, code: true },
      { text: 'Après', heading: false, bullet: null },
    ]);
  });

  it('a fence closes its block only of the same character, at least as long, with nothing after it', () => {
    expect(markdownBlocks('````\n```\nencore\n````')).toEqual([{ text: '```\nencore', heading: false, bullet: null, indent: 1, code: true }]);
    expect(markdownBlocks('~~~\n```js\n```\n~~~')).toEqual([{ text: '```js\n```', heading: false, bullet: null, indent: 1, code: true }]);
    expect(markdownBlocks('```\n``` après\n```')).toEqual([{ text: '``` après', heading: false, bullet: null, indent: 1, code: true }]);
  });

  it('a code block not closed runs to the end; an empty one prints nothing', () => {
    expect(markdownBlocks('~~~\nligne 1\nligne 2')).toEqual([{ text: 'ligne 1\nligne 2', heading: false, bullet: null, indent: 1, code: true }]);
    expect(markdownBlocks('```\n```')).toEqual([]);
  });
});

describe('markdownText', () => {
  it('one line per block, lists with their markers, a code block with its lines', () => {
    expect(markdownText('## Contenu\n\n- **Pose** du carrelage\n  - [x] Ragréage\n1. Nettoyage\n\n```\nréf. A-12\n```')).toBe(
      'Contenu\n• Pose du carrelage\n  [x] Ragréage\n1. Nettoyage\nréf. A-12',
    );
  });
});
