/** The Supabase function that holds the API.Bible key. */
import { handleBibleRequest, matchTranslations } from '@/supabase/functions/bible/handler';

const BIBLES = [
  { id: 'niv', abbreviation: 'NIV', abbreviationLocal: 'NIV', name: 'New International Version' },
  { id: 'nirv', abbreviation: 'NIrV', abbreviationLocal: 'NIrV', name: 'New Readers' },
  { id: 'nkjv', abbreviation: 'NKJV', abbreviationLocal: 'NKJV', name: 'New King James' },
  { id: 'nasb', abbreviation: 'NASB1995', abbreviationLocal: 'NASB', name: 'NASB 1995' },
  { id: 'kjv', abbreviation: 'engKJV', abbreviationLocal: 'KJV', name: 'King James' },
  { id: 'web', abbreviation: 'WEB', abbreviationLocal: 'WEB', name: 'World English' },
];

function fakeFetch(routes: Record<string, unknown>) {
  return jest.fn(async (url: string, _init?: unknown) => {
    const path = Object.keys(routes).find((p) => url.includes(p));
    return {
      ok: Boolean(path),
      status: path ? 200 : 404,
      json: async () => routes[path as string],
    };
  });
}

const config = (fetchImpl: ReturnType<typeof fakeFetch>) => ({
  apiKey: 'secret-key',
  baseUrl: 'https://example.test/v1',
  fetch: fetchImpl,
});

describe('matchTranslations', () => {
  it('offers only the chosen translations, in order, under their usual names', () => {
    expect(matchTranslations(BIBLES).map((b) => [b.id, b.abbreviation])).toEqual([
      ['niv', 'NIV'],
      ['nkjv', 'NKJV'],
      ['nasb', 'NASB'],
      ['kjv', 'KJV'],
    ]);
  });
});

describe('handleBibleRequest', () => {
  it('sends the key upstream and never returns it', async () => {
    const fetchImpl = fakeFetch({ '/bibles?': { data: BIBLES } });

    const result = await handleBibleRequest({ action: 'translations' }, config(fetchImpl));

    expect(result.status).toBe(200);
    expect(fetchImpl.mock.calls[0][1]).toEqual({ headers: { 'api-key': 'secret-key' } });
    expect(JSON.stringify(result.body)).not.toContain('secret-key');
  });

  it('returns a chapter with its neighbours and copyright', async () => {
    const fetchImpl = fakeFetch({
      '/chapters/JHN.3?': {
        data: {
          id: 'JHN.3',
          reference: 'John 3',
          content: [],
          copyright: 'c',
          previous: { id: 'JHN.2' },
          next: { id: 'JHN.4' },
        },
      },
    });

    const result = await handleBibleRequest(
      { action: 'chapter', bibleId: 'abc-01', chapterId: 'JHN.3' },
      config(fetchImpl)
    );

    expect(result.body).toEqual({
      id: 'JHN.3',
      reference: 'John 3',
      content: [],
      copyright: 'c',
      previousId: 'JHN.2',
      nextId: 'JHN.4',
    });
    expect(fetchImpl.mock.calls[0][0]).toContain('content-type=json');
  });

  it.each([
    { action: 'anything' },
    { action: 'books', bibleId: '../keys' },
    { action: 'chapter', bibleId: 'abc', chapterId: 'JHN.3/../../x' },
    null,
  ])('refuses %p without calling upstream', async (request) => {
    const fetchImpl = fakeFetch({});

    const result = await handleBibleRequest(request, config(fetchImpl));

    expect(result.status).toBe(400);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('says it is not set up when there is no key', async () => {
    const result = await handleBibleRequest(
      { action: 'translations' },
      { ...config(fakeFetch({})), apiKey: '' }
    );

    expect(result).toEqual({ status: 503, body: { error: 'not_configured' } });
  });

  it('reports an upstream failure without passing its details on', async () => {
    const result = await handleBibleRequest({ action: 'translations' }, config(fakeFetch({})));

    expect(result).toEqual({ status: 502, body: { error: 'upstream' } });
  });
});
