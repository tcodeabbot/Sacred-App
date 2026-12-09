/**
 * The journal's rules. These are the parts that decide whether an entry is
 * kept, found again, or quietly lost.
 */
import {
  JOURNAL_MAX_LENGTH,
  JOURNAL_TAGS,
  countByTag,
  draftKeyFor,
  entriesToPlainText,
  filterEntries,
  formatEntryDate,
  groupEntriesByMonth,
  journalPromptFor,
  toJournalEntries,
} from '@/lib/journal';
import { JournalEntry, PrayerSession } from '@/types';

function entry(overrides: Partial<JournalEntry> = {}): JournalEntry {
  return {
    id: 'session-1',
    startedAt: new Date('2026-12-08T07:04:00Z'),
    duration: 300,
    triggeredBy: 'Morning Prayer',
    mode: 'written',
    text: 'Thank you for today.',
    tags: [],
    ...overrides,
  };
}

function session(overrides: Partial<PrayerSession> = {}): PrayerSession {
  return {
    id: 'session-1',
    startedAt: new Date('2026-12-08T07:04:00Z'),
    completedAt: new Date('2026-12-08T07:09:00Z'),
    duration: 300,
    triggeredBy: null,
    completed: true,
    ...overrides,
  };
}

describe('turning sessions into entries', () => {
  it('keeps only the sessions that carry writing', () => {
    const entries = toJournalEntries([
      session({ id: 'a', journalEntry: 'Something real' }),
      session({ id: 'b' }),
      session({ id: 'c', journalEntry: '' }),
    ]);

    expect(entries.map((e) => e.id)).toEqual(['a']);
  });

  /**
   * The column is NOT NULL-checked but not blank-checked, so a session saved
   * with only spaces would otherwise appear in the list as an empty card.
   */
  it('treats whitespace as no entry at all', () => {
    expect(toJournalEntries([session({ journalEntry: '   \n  ' })])).toEqual([]);
  });

  it('trims the stored text and defaults missing tags to an empty list', () => {
    const [only] = toJournalEntries([session({ journalEntry: '  kept  ', tags: undefined })]);

    expect(only.text).toBe('kept');
    expect(only.tags).toEqual([]);
  });

  it('returns the newest entry first whatever order the rows arrived in', () => {
    const entries = toJournalEntries([
      session({ id: 'older', startedAt: new Date('2026-12-01T07:00:00Z'), journalEntry: 'a' }),
      session({ id: 'newer', startedAt: new Date('2026-12-08T07:00:00Z'), journalEntry: 'b' }),
    ]);

    expect(entries.map((e) => e.id)).toEqual(['newer', 'older']);
  });
});

describe('grouping by month', () => {
  it('puts each entry under its own month, newest month first', () => {
    const months = groupEntriesByMonth([
      entry({ id: 'nov', startedAt: new Date('2026-11-20T09:00:00Z') }),
      entry({ id: 'dec', startedAt: new Date('2026-12-08T09:00:00Z') }),
      entry({ id: 'dec-2', startedAt: new Date('2026-12-02T09:00:00Z') }),
    ]);

    expect(months.map((m) => m.key)).toEqual(['2026-12', '2026-11']);
    expect(months[0].entries.map((e) => e.id)).toEqual(['dec', 'dec-2']);
  });

  it('does not collapse the same month of different years', () => {
    const months = groupEntriesByMonth([
      entry({ startedAt: new Date('2025-12-08T09:00:00Z') }),
      entry({ startedAt: new Date('2026-12-08T09:00:00Z') }),
    ]);

    expect(months).toHaveLength(2);
  });

  it('gives every month a readable label and no entries nowhere to live', () => {
    const months = groupEntriesByMonth([entry()]);

    expect(months[0].label).toMatch(/December 2026/);
    expect(months[0].entries).toHaveLength(1);
  });

  it('has nothing to group when there is nothing written', () => {
    expect(groupEntriesByMonth([])).toEqual([]);
  });
});

describe('searching and filtering', () => {
  const entries = [
    entry({ id: 'a', text: 'Grateful for the quiet', tags: ['gratitude'] }),
    entry({ id: 'b', text: 'Struggling today', tags: ['struggle', 'request'] }),
    entry({ id: 'c', text: 'Nothing much', triggeredBy: 'Evening Prayer', tags: [] }),
  ];

  it('returns everything when nothing is being asked', () => {
    expect(filterEntries(entries, {})).toHaveLength(3);
  });

  it('matches the text of an entry regardless of case', () => {
    expect(filterEntries(entries, { query: 'GRATEFUL' }).map((e) => e.id)).toEqual(['a']);
  });

  it('also matches what triggered the prayer, so a search can find "Evening"', () => {
    expect(filterEntries(entries, { query: 'evening' }).map((e) => e.id)).toEqual(['c']);
  });

  it('narrows to a tag, and combines the tag with the text search', () => {
    expect(filterEntries(entries, { tag: 'request' }).map((e) => e.id)).toEqual(['b']);
    expect(filterEntries(entries, { tag: 'request', query: 'grateful' })).toEqual([]);
  });

  it('ignores a query that is only whitespace rather than matching nothing', () => {
    expect(filterEntries(entries, { query: '   ' })).toHaveLength(3);
  });

  it('counts how many entries carry each tag', () => {
    expect(countByTag(entries)).toEqual({ gratitude: 1, struggle: 1, request: 1 });
  });
});

describe('prompts', () => {
  it('asks something for every theme the verse library can carry', () => {
    const themes = require('@/constants/scriptures').SCRIPTURE_THEMES as string[];

    for (const theme of themes) {
      expect(journalPromptFor(theme, new Date('2026-12-08T09:00:00Z')).trim()).not.toBe('');
    }
  });

  it('still asks something when the verse has no theme', () => {
    expect(journalPromptFor(undefined).trim()).not.toBe('');
    expect(journalPromptFor('not-a-theme').trim()).not.toBe('');
  });

  /**
   * The prompt must not change while someone is mid-sentence, which is what a
   * random pick per render would do.
   */
  it('gives the same prompt all day for the same theme', () => {
    const morning = journalPromptFor('anxiety', new Date('2026-12-08T06:00:00Z'));
    const evening = journalPromptFor('anxiety', new Date('2026-12-08T22:00:00Z'));

    expect(morning).toBe(evening);
  });

  it('does not ask the same question every day forever', () => {
    const asked = new Set(
      Array.from({ length: 6 }, (_, day) =>
        journalPromptFor('anxiety', new Date(2026, 11, 1 + day))
      )
    );

    expect(asked.size).toBeGreaterThan(1);
  });
});

describe('drafts', () => {
  /**
   * The draft key is the whole reason an interrupted entry survives: the user
   * is being stopped mid-scroll and will switch away from the app.
   */
  it('keys a draft to the prayer that is being written in', () => {
    const first = draftKeyFor(new Date('2026-12-08T07:00:00Z'));
    const second = draftKeyFor(new Date('2026-12-08T09:00:00Z'));

    expect(first).not.toBe(second);
    expect(draftKeyFor(new Date('2026-12-08T07:00:00Z'))).toBe(first);
  });
});

describe('export', () => {
  it('says so plainly rather than producing an empty file', () => {
    expect(entriesToPlainText([])).toMatch(/no reflections/i);
  });

  it('includes the words, the date and what the prayer was', () => {
    const text = entriesToPlainText([entry({ text: 'Help me rest', tags: ['struggle'] })]);

    expect(text).toContain('Help me rest');
    expect(text).toContain('Morning Prayer');
    expect(text).toContain('struggle');
    expect(text).toMatch(/5 mins in prayer/);
  });

  it('separates entries so two reflections cannot read as one', () => {
    const text = entriesToPlainText([
      entry({ id: 'a', text: 'First' }),
      entry({ id: 'b', text: 'Second' }),
    ]);

    expect(text).toContain('---');
  });

  it('never rounds a real prayer down to zero minutes', () => {
    expect(entriesToPlainText([entry({ duration: 31 })])).toMatch(/1 min in prayer/);
  });
});

describe('the constants the composer relies on', () => {
  it('offers a short, unique set of tags', () => {
    expect(new Set(JOURNAL_TAGS).size).toBe(JOURNAL_TAGS.length);
    expect(JOURNAL_TAGS.length).toBeLessThanOrEqual(8);
  });

  it("allows a real prayer's worth of writing", () => {
    expect(JOURNAL_MAX_LENGTH).toBeGreaterThan(1000);
  });

  it('formats an entry date a person can read', () => {
    expect(formatEntryDate(new Date('2026-12-08T07:04:00Z'))).toMatch(/Dec/);
  });
});
