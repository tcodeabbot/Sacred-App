/**
 * The rules of the `bible` function: which requests are allowed through to
 * API.Bible and what comes back. No Deno APIs here, so Jest can test it.
 * The API key stays on this side; the app never sees it.
 */

export interface BibleConfig {
  apiKey: string;
  baseUrl: string;
  fetch: (url: string, init: { headers: Record<string, string> }) => Promise<{
    ok: boolean;
    status: number;
    json: () => Promise<any>;
  }>;
}

export interface BibleResult {
  status: number;
  body: unknown;
}

/** The translations Sacred offers, in the order the app lists them. */
const OFFERED = ['NIV', 'NKJV', 'NASB', 'KJV'];

const BIBLE_ID = /^[A-Za-z0-9-]{1,40}$/;
const CHAPTER_ID = /^[A-Za-z0-9]{2,5}\.(\d{1,3}|intro)$/;

/**
 * One entry per offered name. API.Bible's abbreviations carry prefixes and
 * years (engKJV, NASB1995), so match on the start after any "eng".
 */
export function matchTranslations(bibles: any[]) {
  return OFFERED.flatMap((wanted) => {
    const pattern = new RegExp(`^(eng)?${wanted}(?![A-Za-z])`);
    const found = bibles.find(
      (b) => pattern.test(b.abbreviationLocal ?? '') || pattern.test(b.abbreviation ?? '')
    );
    if (!found) return [];
    return [
      {
        id: found.id,
        abbreviation: wanted,
        name: found.nameLocal || found.name,
        copyright: found.copyright ?? '',
        info: found.info ?? '',
      },
    ];
  });
}

async function upstream(config: BibleConfig, path: string): Promise<any> {
  const response = await config.fetch(`${config.baseUrl}${path}`, {
    headers: { 'api-key': config.apiKey },
  });
  if (!response.ok) throw new Error(`upstream ${response.status}`);
  return response.json();
}

const BAD_REQUEST: BibleResult = { status: 400, body: { error: 'bad_request' } };

export async function handleBibleRequest(
  request: any,
  config: BibleConfig
): Promise<BibleResult> {
  const { action, bibleId, chapterId } = request ?? {};

  if (!['translations', 'books', 'chapter'].includes(action)) return BAD_REQUEST;
  if (action !== 'translations' && !BIBLE_ID.test(bibleId ?? '')) return BAD_REQUEST;
  if (action === 'chapter' && !CHAPTER_ID.test(chapterId ?? '')) return BAD_REQUEST;
  if (!config.apiKey) return { status: 503, body: { error: 'not_configured' } };

  try {
    if (action === 'translations') {
      const { data } = await upstream(config, '/bibles?language=eng&include-full-details=true');
      return { status: 200, body: { translations: matchTranslations(data ?? []) } };
    }

    if (action === 'books') {
      const { data } = await upstream(config, `/bibles/${bibleId}/books?include-chapters=true`);
      return {
        status: 200,
        body: {
          books: (data ?? []).map((book: any) => ({
            id: book.id,
            name: book.name,
            chapters: (book.chapters ?? [])
              .filter((c: any) => c.number !== 'intro')
              .map((c: any) => ({ id: c.id, number: c.number })),
          })),
        },
      };
    }

    const query =
      'content-type=json&include-notes=false&include-titles=true&include-verse-numbers=true';
    const { data } = await upstream(config, `/bibles/${bibleId}/chapters/${chapterId}?${query}`);
    const neighbour = (n: any) => (n?.id && !n.id.includes('intro') ? n.id : null);
    return {
      status: 200,
      body: {
        id: data.id,
        reference: data.reference,
        content: data.content,
        copyright: data.copyright ?? '',
        previousId: neighbour(data.previous),
        nextId: neighbour(data.next),
      },
    };
  } catch (error) {
    console.error('bible:', error);
    return { status: 502, body: { error: 'upstream' } };
  }
}
