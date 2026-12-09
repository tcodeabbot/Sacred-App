/**
 * Proxy between Sacred and API.Bible.
 *
 * Secrets (Supabase dashboard → Edge Functions → Secrets):
 *   BIBLE_API_KEY       required
 *   BIBLE_API_BASE_URL  optional, defaults to https://rest.api.bible/v1
 */
import { handleBibleRequest } from './handler.ts';

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

/** Only signed-in accounts may spend the shared request allowance. */
async function isSignedIn(authorization: string | null): Promise<boolean> {
  if (!authorization) return false;
  const response = await fetch(`${Deno.env.get('SUPABASE_URL')}/auth/v1/user`, {
    headers: {
      Authorization: authorization,
      apikey: Deno.env.get('SUPABASE_ANON_KEY') ?? '',
    },
  });
  return response.ok;
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return reply(405, { error: 'method' });
  if (!(await isSignedIn(req.headers.get('Authorization')))) {
    return reply(401, { error: 'unauthorized' });
  }

  const body = await req.json().catch(() => null);
  const result = await handleBibleRequest(body, {
    apiKey: Deno.env.get('BIBLE_API_KEY') ?? '',
    baseUrl: (Deno.env.get('BIBLE_API_BASE_URL') || 'https://rest.api.bible/v1').replace(/\/+$/, ''),
    fetch: (url, init) => fetch(url, init),
  });
  return reply(result.status, result.body);
});
