/**
 * The journal's rules, kept out of the screens so they can be tested.
 *
 * A journal entry is not its own record: it is the text on a prayer_sessions
 * row. That choice is the reason an entry can always say which prayer produced
 * it, how long that prayer ran and what interrupted it, and the reason there is
 * no second place for written prayer to drift to.
 */
import { JournalEntry, PrayerSession } from '@/types';

/** The most a single entry may hold. Long enough for a real prayer, short enough to stay readable. */
export const JOURNAL_MAX_LENGTH = 4000;

/**
 * The tags an entry can carry.
 *
 * Written into prayer_sessions.tags, a column that already existed and was
 * only ever written as an empty array. Deliberately few: a tag list long
 * enough to need scrolling is a list nobody uses.
 */
export const JOURNAL_TAGS = [
  'gratitude',
  'struggle',
  'request',
  'confession',
  'praise',
  'guidance',
] as const;

export type JournalTag = (typeof JOURNAL_TAGS)[number];

/**
 * Prompts, by the theme of the day's verse.
 *
 * The blank page is the reason journals go unused, so the composer always
 * shows a question. Keyed to the verse the user has just been reading, so the
 * prompt follows the thought rather than interrupting it.
 */
const PROMPTS_BY_THEME: Record<string, string[]> = {
  stillness: ['What quietens when you stop moving?', 'What is the noise you came here to get away from?'],
  attention: ['What has had your attention today?', 'What would you rather have been looking at?'],
  anxiety: ['What are you carrying right now?', 'Name the thing you keep turning over.'],
  rest: ['Where are you tired?', 'What would real rest look like this week?'],
  trust: ['What are you finding hard to hand over?', 'Where do you need to trust God today?'],
  strength: ['Where are you running out?', 'What do you need strength for today?'],
  provision: ['What are you waiting on?', 'What has already been provided that you stopped noticing?'],
  gratitude: ['What are you thankful for today?', 'Name three things from the last day.'],
  guidance: ['What decision is in front of you?', 'Where do you need direction?'],
  hope: ['What are you hoping for?', 'What would you like to be true a year from now?'],
  forgiveness: ['What do you need to put down?', 'Who comes to mind when you read this?'],
  'self-control': ['What keeps pulling at you?', 'What did you reach for today instead of this?'],
  presence: ['What do you want to say to God right now?', 'Where did you notice God today?'],
  humility: ['What are you trying to prove?', 'Where could you ask for help?'],
  identity: ['Who have you been trying to be today?', 'What do you believe about yourself right now?'],
  perseverance: ['What are you close to giving up on?', 'What is worth continuing?'],
  joy: ['What was good about today?', 'When did you last feel light?'],
  fear: ['What are you afraid of?', 'What is the worst case you keep rehearsing?'],
  love: ['Who needs your love today?', 'Who do you need to pray for?'],
  wisdom: ['What are you unsure about?', 'What question would you ask if you knew you would get an answer?'],
  comparison: ['Who have you been measuring yourself against?', 'What are you envious of today?'],
  time: ['Where did today go?', 'What do you want tomorrow to hold?'],
};

/** Used when the verse carries no theme, or a theme with no prompts yet. */
const DEFAULT_PROMPTS = [
  'What do you want to say to God right now?',
  'What are you carrying today?',
  'Who needs prayer today?',
];

/**
 * The prompt to show above the composer.
 *
 * Stable for a given theme and day, so it does not change under the user while
 * they are mid-sentence, and varies across days so the same question does not
 * become wallpaper.
 */
export function journalPromptFor(theme: string | undefined, date: Date = new Date()): string {
  const pool = (theme && PROMPTS_BY_THEME[theme]) || DEFAULT_PROMPTS;
  const dayIndex = Math.floor(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000
  );

  return pool[((dayIndex % pool.length) + pool.length) % pool.length];
}

/**
 * Where an in-progress entry is parked on the device.
 *
 * Keyed to the moment the prayer began, so a prayer resumed from Home finds
 * its own draft and not the one before it. Someone interrupted mid-scroll will
 * switch away from the app; losing what they had written the first time is
 * enough to stop them writing again.
 */
export function draftKeyFor(startedAt: Date): string {
  return `sacred.journal.draft.${startedAt.getTime()}`;
}

/** Turns the sessions that carry writing into journal entries, newest first. */
export function toJournalEntries(sessions: PrayerSession[]): JournalEntry[] {
  return sessions
    .filter((session) => Boolean(session.journalEntry?.trim()))
    .map((session) => ({
      id: session.id,
      startedAt: session.startedAt,
      duration: session.duration,
      triggeredBy: session.triggeredBy,
      mode: session.mode,
      text: (session.journalEntry ?? '').trim(),
      tags: session.tags ?? [],
    }))
    .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime());
}

export interface JournalMonth {
  /** Sortable key, `YYYY-MM`. */
  key: string;
  /** What the section header reads, e.g. "December 2026". */
  label: string;
  entries: JournalEntry[];
}

/**
 * Groups entries under the month they were written, newest month first.
 *
 * A flat list of reflections stops being navigable after a few weeks; the month
 * is the unit people actually remember writing in.
 */
export function groupEntriesByMonth(entries: JournalEntry[]): JournalMonth[] {
  const months = new Map<string, JournalMonth>();

  for (const entry of entries) {
    const date = entry.startedAt;
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;

    let month = months.get(key);
    if (!month) {
      month = {
        key,
        label: date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
        entries: [],
      };
      months.set(key, month);
    }
    month.entries.push(entry);
  }

  return [...months.values()]
    .sort((a, b) => b.key.localeCompare(a.key))
    .map((month) => ({
      ...month,
      entries: [...month.entries].sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime()),
    }));
}

export interface JournalFilter {
  /** Free text, matched against the entry and what triggered the prayer. */
  query?: string;
  /** When set, only entries carrying this tag. */
  tag?: string | null;
}

/** Narrows a list of entries to what the search field and tag chip are asking for. */
export function filterEntries(entries: JournalEntry[], filter: JournalFilter): JournalEntry[] {
  const query = filter.query?.trim().toLowerCase() ?? '';

  return entries.filter((entry) => {
    if (filter.tag && !entry.tags.includes(filter.tag)) return false;
    if (!query) return true;

    const haystack = `${entry.text} ${entry.triggeredBy ?? ''}`.toLowerCase();
    return haystack.includes(query);
  });
}

/** How many of these entries carry each tag, for the filter chips. */
export function countByTag(entries: JournalEntry[]): Record<string, number> {
  const counts: Record<string, number> = {};

  for (const entry of entries) {
    for (const tag of entry.tags) {
      counts[tag] = (counts[tag] ?? 0) + 1;
    }
  }

  return counts;
}

/** The date line on an entry, e.g. "Mon 8 Dec 2026, 7:04 AM". */
export function formatEntryDate(startedAt: Date): string {
  return startedAt.toLocaleString('en-US', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

/**
 * Everything the user has written, as plain text they can keep.
 *
 * The point is that a journal the user cannot get out of the app is not really
 * theirs. Shared through the system share sheet, so it needs no new dependency
 * and no server round trip.
 */
export function entriesToPlainText(entries: JournalEntry[]): string {
  if (entries.length === 0) return 'No reflections yet.';

  const body = entries
    .map((entry) => {
      const minutes = Math.max(1, Math.round(entry.duration / 60));
      const lines = [
        formatEntryDate(entry.startedAt),
        `${minutes} min${minutes === 1 ? '' : 's'} in prayer${entry.triggeredBy ? ` · ${entry.triggeredBy}` : ''}`,
      ];

      if (entry.tags.length > 0) lines.push(entry.tags.join(', '));
      lines.push('', entry.text);

      return lines.join('\n');
    })
    .join('\n\n---\n\n');

  return `Sacred — my reflections\n\n${body}\n`;
}
