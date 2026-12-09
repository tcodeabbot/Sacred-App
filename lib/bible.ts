/** Pure rules behind the Bible reader. */

export interface BibleTranslation {
  id: string;
  abbreviation: string;
  name: string;
  copyright?: string;
  info?: string;
}

export interface BibleBook {
  id: string;
  name: string;
  chapters: { id: string; number: string }[];
}

export interface BibleChapter {
  id: string;
  reference: string;
  content: unknown;
  copyright: string;
  previousId: string | null;
  nextId: string | null;
}

/** Either a verse number or a run of text. */
export interface BibleSpan {
  verse?: string;
  text?: string;
}

export interface BibleBlock {
  kind: 'heading' | 'subtitle' | 'paragraph' | 'poetry';
  indent: number;
  spans: BibleSpan[];
}

/** API.Bible's starting chapter for a first visit. */
export const FIRST_CHAPTER_ID = 'JHN.1';

/** Where each publisher can be found, which their terms ask us to link. */
export const PUBLISHER_LINKS: Record<string, string> = {
  NIV: 'https://www.biblica.com',
  NKJV: 'https://www.thomasnelson.com',
  NASB: 'https://www.lockman.org',
};

function blockShape(style: string): Pick<BibleBlock, 'kind' | 'indent'> {
  if (/^(s|ms|mr|sr|sp)\d?$/.test(style)) return { kind: 'heading', indent: 0 };
  if (/^(d|r|qa)$/.test(style)) return { kind: 'subtitle', indent: 0 };
  const poetry = /^(q|qm|li)(\d?)$/.exec(style);
  if (poetry) return { kind: 'poetry', indent: Number(poetry[2] || 1) };
  return { kind: 'paragraph', indent: 0 };
}

/**
 * Turns API.Bible's JSON content into paragraphs. Anything unrecognised is
 * walked rather than skipped: the terms forbid changing the text, and that
 * includes dropping some of it.
 */
export function parseChapter(content: unknown): BibleBlock[] {
  if (!Array.isArray(content)) return [];

  const blocks: BibleBlock[] = [];
  let current: BibleBlock | null = null;

  const push = (span: BibleSpan) => {
    if (!current) {
      current = { kind: 'paragraph', indent: 0, spans: [] };
      blocks.push(current);
    }
    current.spans.push(span);
  };

  const walk = (node: any, divineName: boolean) => {
    if (!node) return;
    if (node.type === 'text') {
      const value = String(node.text ?? '');
      if (value) push({ text: divineName ? value.toUpperCase() : value });
      return;
    }
    if (node.name === 'verse' && node.attrs?.number) {
      push({ verse: String(node.attrs.number) });
      return;
    }
    const style = String(node.attrs?.style ?? '');
    const isPara = node.name === 'para';
    if (isPara) {
      current = { ...blockShape(style), spans: [] };
      blocks.push(current);
    }
    for (const child of node.items ?? []) walk(child, divineName || style === 'nd');
    // A table cell would otherwise run into its neighbour.
    if (node.name === 'cell') push({ text: ' ' });
    if (isPara) current = null;
  };

  for (const node of content) walk(node, false);
  return blocks.filter((block) => block.spans.length > 0);
}

export function pickTranslation(
  translations: BibleTranslation[],
  savedId: string | null | undefined
): BibleTranslation | null {
  return translations.find((t) => t.id === savedId) ?? translations[0] ?? null;
}

/** "Genesis 2" for a chapter id, from the book list. */
export function adjacentLabel(books: BibleBook[], chapterId: string): string | null {
  for (const book of books) {
    const chapter = book.chapters.find((c) => c.id === chapterId);
    if (chapter) return `${book.name} ${chapter.number}`;
  }
  return null;
}

/** Copyright notices arrive as small HTML fragments. */
export function stripMarkup(html: string): string {
  return html
    .replace(/<\/(p|div|li|h\d)>|<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&copy;/g, '©')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
}
