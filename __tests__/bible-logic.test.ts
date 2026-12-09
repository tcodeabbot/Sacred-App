import { adjacentLabel, parseChapter, pickTranslation, stripMarkup } from '@/lib/bible';

const text = (value: string) => ({ type: 'text', text: value });
const verse = (number: string) => ({
  type: 'tag',
  name: 'verse',
  attrs: { number },
  items: [text(number)],
});
const para = (style: string, ...items: unknown[]) => ({
  type: 'tag',
  name: 'para',
  attrs: { style },
  items,
});

describe('parseChapter', () => {
  it('keeps headings, verse numbers and verse text', () => {
    const blocks = parseChapter([
      para('s1', text('The Beginning')),
      para('p', verse('1'), text('In the beginning. '), verse('2'), text('And then.')),
    ]);

    expect(blocks).toEqual([
      { kind: 'heading', indent: 0, spans: [{ text: 'The Beginning' }] },
      {
        kind: 'paragraph',
        indent: 0,
        spans: [
          { verse: '1' },
          { text: 'In the beginning. ' },
          { verse: '2' },
          { text: 'And then.' },
        ],
      },
    ]);
  });

  it('indents poetry by its level', () => {
    const [first, second] = parseChapter([para('q1', text('a')), para('q2', text('b'))]);

    expect(first).toMatchObject({ kind: 'poetry', indent: 1 });
    expect(second).toMatchObject({ kind: 'poetry', indent: 2 });
  });

  it('loses no words inside nested styling, and capitalises the divine name', () => {
    const [block] = parseChapter([
      para(
        'p',
        { type: 'tag', name: 'char', attrs: { style: 'wj' }, items: [text('Follow ')] },
        { type: 'tag', name: 'char', attrs: { style: 'nd' }, items: [text('Lord')] }
      ),
    ]);

    expect(block.spans.map((s) => s.text).join('')).toBe('Follow LORD');
  });

  it('keeps text from structures it does not know, such as tables', () => {
    const blocks = parseChapter([
      {
        type: 'tag',
        name: 'table',
        items: [{ type: 'tag', name: 'row', items: [para('p', text('Reuben'))] }],
      },
    ]);

    expect(blocks[0].spans).toEqual([{ text: 'Reuben' }]);
  });

  it('returns nothing for unusable content rather than throwing', () => {
    expect(parseChapter(undefined)).toEqual([]);
    expect(parseChapter('plain string')).toEqual([]);
  });
});

describe('pickTranslation', () => {
  const list = [
    { id: 'a', abbreviation: 'NIV', name: 'New International Version' },
    { id: 'b', abbreviation: 'NKJV', name: 'New King James Version' },
  ];

  it('keeps the saved translation when it is still offered', () => {
    expect(pickTranslation(list, 'b')?.id).toBe('b');
  });

  it('falls back to the first when the saved one has gone', () => {
    expect(pickTranslation(list, 'zzz')?.id).toBe('a');
    expect(pickTranslation([], 'a')).toBeNull();
  });
});

describe('helpers', () => {
  it('turns copyright markup into readable text', () => {
    expect(stripMarkup('<p>Used &amp; kept.</p><p>All rights reserved.</p>')).toBe(
      'Used & kept.\nAll rights reserved.'
    );
  });

  it('names the neighbouring chapter from the book list', () => {
    const books = [{ id: 'GEN', name: 'Genesis', chapters: [{ id: 'GEN.2', number: '2' }] }];

    expect(adjacentLabel(books, 'GEN.2')).toBe('Genesis 2');
    expect(adjacentLabel(books, 'EXO.1')).toBeNull();
  });
});
