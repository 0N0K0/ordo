/**
 * Markdown of a text printed outside the app (the PDF of a document, its Factur-X): its blocks, marks removed. A link
 * is printed with its address, but a link of the app (a file attached, a task reference « #12 ») with its text alone;
 * a mention « @nom » and a reference typed « #12 » stay as typed, text alone too.
 */

/** Block of a markdown text, as printed: plain paragraph, heading, list item or code block. */
export interface TextBlock {
  text: string;
  heading: boolean;
  /** Marker of a list item (« • », « 1. »), of a task item (« 1 » done, « 0 » to do); null: none. */
  bullet: string | null;
  indent?: number;
  task?: boolean;
  /** A code block: its lines as written, line breaks kept, no mark removed. */
  code?: boolean;
}

/** Fence opening a code block: three « ` » or « ~ » or more (up to three spaces before it), its language after it. */
const OPENING_FENCE = /^ {0,3}(`{3,}|~{3,})/;

/**
 * Whether a line closes a code block (CommonMark): a fence of the same character as its opening one, at least as
 * long, nothing after it but spaces.
 * @param {string} line Line.
 * @param {string} opening Fence that opened the block (« ``` », « ~~~~ »…).
 * @returns {boolean} The block ends.
 */
function closesFence(line: string, opening: string): boolean {
  const fence = /^ {0,3}(`{3,}|~{3,})\s*$/.exec(line)?.[1];
  return fence !== undefined && fence[0] === opening[0] && fence.length >= opening.length;
}

/**
 * Inline marks of a text removed: images and links (with their address, except those of the app), bold, italic,
 * struck, code, quote.
 * @param {string} text Text.
 * @returns {string} Text.
 */
const inline = (text: string) =>
  text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    // A link of the app (a file attached, a task: « /api/… », « ?task=… ») is no address for the reader: its text alone.
    .replace(/\[([^\]]+)\]\(([/?][^)]*)\)/g, '$1')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/\*(.+?)\*/g, '$1')
    .replace(/(^|\W)_([^_]+)_(?!\w)/g, '$1$2')
    .replace(/~~(.+?)~~/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^\s*>\s?/, '');

/**
 * Markdown as printable blocks: headings, list items, code blocks and paragraphs, inline marks removed (`inline`); a
 * code block (between fences of « ` » or « ~ », `closesFence`) keeps its lines as written, its fences left out (one
 * not closed runs to the end).
 * @param {string} markdown Markdown.
 * @returns {TextBlock[]} Blocks.
 */
export function markdownBlocks(markdown: string): TextBlock[] {
  const blocks: TextBlock[] = [];
  let paragraph: string[] = [];
  // Lines of the code block being read, and the fence that opened it; null: out of one.
  let code: string[] | null = null;
  let fence = '';

  /**
   * Ends the paragraph being read.
   * @returns {void}
   */
  const flush = () => {
    if (paragraph.length) {
      blocks.push({ text: inline(paragraph.join(' ')), heading: false, bullet: null });
      paragraph = [];
    }
  };

  /**
   * Ends the code block being read (an empty one prints nothing).
   * @returns {void}
   */
  const endCode = () => {
    if (code?.some((line) => line.trim())) blocks.push({ text: code.join('\n'), heading: false, bullet: null, indent: 1, code: true });
    code = null;
  };

  for (const raw of markdown.split('\n')) {
    const line = raw.replace(/\s+$/, '');
    if (code) {
      if (closesFence(line, fence)) endCode();
      else code.push(line);
      continue;
    }
    const opening = OPENING_FENCE.exec(line)?.[1];
    if (opening) {
      flush();
      code = [];
      fence = opening;
      continue;
    }

    const trimmed = line.trim();

    if (!trimmed || /^(-{3,}|\*{3,})$/.test(trimmed)) {
      flush();
      continue;
    }

    const heading = /^#{1,6}\s+(.*)$/.exec(trimmed);
    if (heading) {
      flush();
      blocks.push({ text: inline(heading[1]), heading: true, bullet: null });
      continue;
    }

    const indent = Math.floor((line.length - line.trimStart().length) / 2);

    const task = /^[-*+]\s+\[([ xX])\]\s+(.*)$/.exec(trimmed);
    if (task) {
      flush();
      blocks.push({ text: inline(task[2]), heading: false, bullet: task[1].toLowerCase() === 'x' ? '1' : '0', indent, task: true });
      continue;
    }

    const bullet = /^[-*+]\s+(.*)$/.exec(trimmed);
    if (bullet) {
      flush();
      blocks.push({ text: inline(bullet[1]), heading: false, bullet: '•', indent });
      continue;
    }

    const ordered = /^(\d+)[.)]\s+(.*)$/.exec(trimmed);
    if (ordered) {
      flush();
      blocks.push({ text: inline(ordered[2]), heading: false, bullet: `${ordered[1]}.`, indent });
      continue;
    }

    paragraph.push(trimmed);
  }

  flush();
  endCode();
  return blocks;
}

/**
 * Markdown as plain text, from its printed blocks (`markdownBlocks`): one line per block (a code block: its lines),
 * a list item after its marker (« • », « 1. », « [x] » or « [ ] » for a task), indented two spaces a level.
 * @param {string} markdown Markdown.
 * @returns {string} Text.
 */
export function markdownText(markdown: string): string {
  return markdownBlocks(markdown)
    .map((block) => {
      if (block.code) return block.text;
      const marker = block.task ? `[${block.bullet === '1' ? 'x' : ' '}] ` : block.bullet ? `${block.bullet} ` : '';
      return `${'  '.repeat(block.indent ?? 0)}${marker}${block.text}`;
    })
    .join('\n');
}
