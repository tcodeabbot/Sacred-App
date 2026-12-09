/**
 * The verse library and the rules for browsing it.
 *
 * The data assertions here are the ones that matter for a scripture app: a
 * verse with no reference, a duplicate id or a missing translation is a bug a
 * reader will see, and the rotation only works if the ids are unique.
 */
import { scriptures, SCRIPTURE_THEMES } from '@/constants/scriptures';
import {
  availableThemes,
  filterScriptures,
  findScripture,
  scriptureToPlainText,
} from '@/lib/scripture';
import { getDailyScripture } from '@/lib/home';

describe('the verse library', () => {
  /**
   * The app shipped with six verses, which meant "verse of the day" repeated
   * every six days and someone interrupted several times an hour saw the same
   * handful of lines. The number is the feature.
   */
  it('is long enough that the verse of the day is not a weekly repeat', () => {
    expect(scriptures.length).toBeGreaterThanOrEqual(60);
  });

  it('gives every verse a unique id', () => {
    const ids = scriptures.map((verse) => verse.id);

    expect(new Set(ids).size).toBe(ids.length);
  });

  it('gives every verse text, a reference, a theme and a reflection', () => {
    for (const verse of scriptures) {
      expect(verse.text.trim()).not.toBe('');
      expect(verse.reference.trim()).not.toBe('');
      expect(verse.theme).toBeTruthy();
      expect(verse.whyToday?.trim()).not.toBe('');
    }
  });

  /**
   * Licensing, not pedantry: the verses this replaced were worded as in a
   * modern copyrighted translation the project holds no licence for.
   */
  it('quotes only public-domain translations, and says which one', () => {
    for (const verse of scriptures) {
      expect(['KJV', 'WEB']).toContain(verse.translation);
    }
  });

  it('only uses themes the prompt list knows about', () => {
    for (const verse of scriptures) {
      expect(SCRIPTURE_THEMES).toContain(verse.theme as never);
    }
  });

  it('carries no duplicated verse text', () => {
    const texts = scriptures.map((verse) => verse.text);

    expect(new Set(texts).size).toBe(texts.length);
  });
});

describe('the verse of the day', () => {
  it('is the same verse all day and changes the next day', () => {
    const morning = getDailyScripture(new Date(2026, 11, 8, 6, 0));
    const evening = getDailyScripture(new Date(2026, 11, 8, 23, 0));
    const tomorrow = getDailyScripture(new Date(2026, 11, 9, 6, 0));

    expect(morning).toBe(evening);
    expect(tomorrow).not.toBe(morning);
  });

  it('reaches every verse in the library over a full cycle', () => {
    const seen = new Set(
      Array.from({ length: scriptures.length }, (_, day) =>
        getDailyScripture(new Date(2026, 0, 1 + day)).id
      )
    );

    expect(seen.size).toBe(scriptures.length);
  });
});

describe('browsing the library', () => {
  it('lists the themes present, sorted, without repeats', () => {
    const themes = availableThemes();

    expect(new Set(themes).size).toBe(themes.length);
    expect(themes).toEqual([...themes].sort((a, b) => a.localeCompare(b)));
  });

  it('returns the whole library when nothing is being asked', () => {
    expect(filterScriptures({})).toHaveLength(scriptures.length);
  });

  it('searches the verse, the reference and the theme', () => {
    expect(filterScriptures({ query: 'Psalm 46' }).map((v) => v.id)).toContain('ps-46-10');
    expect(filterScriptures({ query: 'be still' }).map((v) => v.id)).toContain('ps-46-10');
    expect(filterScriptures({ query: 'comparison' }).length).toBeGreaterThan(0);
  });

  it('narrows to one theme', () => {
    const anxious = filterScriptures({ theme: 'anxiety' });

    expect(anxious.length).toBeGreaterThan(0);
    for (const verse of anxious) expect(verse.theme).toBe('anxiety');
  });

  it('shows only saved verses on the Saved tab, and nothing when none are saved', () => {
    expect(filterScriptures({ savedOnly: true, savedIds: ['ps-23-1'] }).map((v) => v.id)).toEqual([
      'ps-23-1',
    ]);
    expect(filterScriptures({ savedOnly: true, savedIds: [] })).toEqual([]);
  });

  it('ignores a whitespace-only search rather than matching nothing', () => {
    expect(filterScriptures({ query: '  ' })).toHaveLength(scriptures.length);
  });

  it('looks a verse up by id, and says so when there is no such verse', () => {
    expect(findScripture('ps-46-10')?.reference).toBe('Psalm 46:10');
    expect(findScripture('nope')).toBeUndefined();
  });

  it('shares a verse with its reference and translation attached', () => {
    const text = scriptureToPlainText(scriptures[0]);

    expect(text).toContain(scriptures[0].text);
    expect(text).toContain(scriptures[0].reference);
    expect(text).toContain(scriptures[0].translation);
  });
});
