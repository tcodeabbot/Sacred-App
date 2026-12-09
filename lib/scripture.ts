/**
 * Rules for the verse library screen, kept out of the screen so they can be
 * tested.
 *
 * getDailyScripture — which verse today is — stays in lib/home.ts, because the
 * home screen, the intercept screen and the prayer screen all read it and it
 * belongs with the rest of what "today" means.
 */
import { Scripture } from '@/types';
import { scriptures } from '@/constants/scriptures';

/** The themes actually present in the library, in the order they first appear. */
export function availableThemes(list: Scripture[] = scriptures): string[] {
  const seen: string[] = [];

  for (const verse of list) {
    if (verse.theme && !seen.includes(verse.theme)) seen.push(verse.theme);
  }

  return seen.sort((a, b) => a.localeCompare(b));
}

export interface ScriptureFilter {
  /** Free text, matched against the verse, its reference and its theme. */
  query?: string;
  /** When set, only verses carrying this theme. */
  theme?: string | null;
  /** When set, only verses whose id is in this set. */
  savedOnly?: boolean;
  savedIds?: string[];
}

/** Narrows the library to what the search field, theme chip and Saved tab ask for. */
export function filterScriptures(
  filter: ScriptureFilter,
  list: Scripture[] = scriptures
): Scripture[] {
  const query = filter.query?.trim().toLowerCase() ?? '';
  const saved = new Set(filter.savedIds ?? []);

  return list.filter((verse) => {
    if (filter.savedOnly && !saved.has(verse.id)) return false;
    if (filter.theme && verse.theme !== filter.theme) return false;
    if (!query) return true;

    const haystack = `${verse.text} ${verse.reference} ${verse.theme ?? ''}`.toLowerCase();
    return haystack.includes(query);
  });
}

/** Looks a verse up by id, for a saved verse whose text came from the database. */
export function findScripture(
  scriptureId: string,
  list: Scripture[] = scriptures
): Scripture | undefined {
  return list.find((verse) => verse.id === scriptureId);
}

/** The verse as one shareable line, e.g. `"Be still…" — Psalm 46:10 (KJV)`. */
export function scriptureToPlainText(verse: Scripture): string {
  return `“${verse.text}”\n— ${verse.reference} (${verse.translation})`;
}
