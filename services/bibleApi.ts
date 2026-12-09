/**
 * Reads the Bible through the `bible` Supabase function, keeping what was read
 * on the phone for a while so it opens quickly and spends fewer requests.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '@/config/supabase';
import { BibleBook, BibleChapter, BibleTranslation } from '@/lib/bible';

const DAY_MS = 24 * 60 * 60 * 1000;

/** API.Bible requires saved text to be refreshed at least every 30 days. */
export const CACHE_MAX_AGE_MS = 29 * DAY_MS;

/** The translation list changes when access changes, so check it daily. */
const TRANSLATIONS_MAX_AGE_MS = DAY_MS;

const CACHE_PREFIX = 'bible:cache:';
const POSITION_KEY = 'bible:position';
const MAX_ENTRIES = 80;

export class BibleError extends Error {
  constructor(public reason: 'not_configured' | 'unauthorized' | 'unavailable') {
    super(`Bible ${reason}`);
  }
}

async function request<T>(body: Record<string, string>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('bible', { body });
  if (error || !data) {
    const status = (error as { context?: { status?: number } } | null)?.context?.status;
    throw new BibleError(
      status === 503 || status === 404
        ? 'not_configured'
        : status === 401
          ? 'unauthorized'
          : 'unavailable'
    );
  }
  return data as T;
}

/** Drops expired copies, then the oldest ones past the size limit. */
async function prune(): Promise<void> {
  const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(CACHE_PREFIX));
  const entries = (await AsyncStorage.multiGet(keys)).map(([key, raw]) => ({
    key,
    savedAt: raw ? (JSON.parse(raw).savedAt as number) : 0,
  }));
  entries.sort((a, b) => b.savedAt - a.savedAt);
  const stale = entries.filter(
    (e, index) => index >= MAX_ENTRIES || Date.now() - e.savedAt > CACHE_MAX_AGE_MS
  );
  if (stale.length) await AsyncStorage.multiRemove(stale.map((e) => e.key));
}

async function cached<T>(key: string, maxAge: number, load: () => Promise<T>): Promise<T> {
  const storageKey = CACHE_PREFIX + key;
  try {
    const raw = await AsyncStorage.getItem(storageKey);
    if (raw) {
      const { savedAt, value } = JSON.parse(raw);
      if (Date.now() - savedAt <= maxAge) return value as T;
    }
  } catch {
    // A damaged copy is the same as no copy.
  }

  const value = await load();
  try {
    await AsyncStorage.setItem(storageKey, JSON.stringify({ savedAt: Date.now(), value }));
    await prune();
  } catch {
    // Saving is a convenience; the reader still has the text.
  }
  return value;
}

export function getBibleTranslations(): Promise<BibleTranslation[]> {
  return cached('translations', TRANSLATIONS_MAX_AGE_MS, async () => {
    const { translations } = await request<{ translations: BibleTranslation[] }>({
      action: 'translations',
    });
    // An empty list means the key has no access yet; do not remember that.
    if (!translations.length) throw new BibleError('not_configured');
    return translations;
  });
}

export function getBibleBooks(bibleId: string): Promise<BibleBook[]> {
  return cached(`books:${bibleId}`, CACHE_MAX_AGE_MS, async () => {
    const { books } = await request<{ books: BibleBook[] }>({ action: 'books', bibleId });
    return books;
  });
}

export function getBibleChapter(bibleId: string, chapterId: string): Promise<BibleChapter> {
  return cached(`chapter:${bibleId}:${chapterId}`, CACHE_MAX_AGE_MS, () =>
    request<BibleChapter>({ action: 'chapter', bibleId, chapterId })
  );
}

export interface ReadingPosition {
  bibleId: string;
  chapterId: string;
}

export async function loadReadingPosition(): Promise<ReadingPosition | null> {
  try {
    const raw = await AsyncStorage.getItem(POSITION_KEY);
    return raw ? (JSON.parse(raw) as ReadingPosition) : null;
  } catch {
    return null;
  }
}

export async function saveReadingPosition(position: ReadingPosition): Promise<void> {
  await AsyncStorage.setItem(POSITION_KEY, JSON.stringify(position)).catch(() => {});
}

export async function clearReadingPosition(): Promise<void> {
  await AsyncStorage.removeItem(POSITION_KEY).catch(() => {});
}
