/**
 * The verse library now lives in constants/scriptures.ts, which holds 77
 * verses rather than the six that used to sit here — long enough that "verse
 * of the day" is a rotation instead of a weekly repeat. Re-exported so the
 * existing imports from this module keep working.
 */
export { scriptures, SCRIPTURE_THEMES } from './scriptures';
export type { ScriptureTheme } from './scriptures';

export const prayerCategories = ['All', 'Morning', 'Evening', 'Gratitude', 'Peace'];

export const prayers = [
  {
    id: '1',
    title: 'Morning Offering',
    description: 'Start your day with intention and gratitude',
    duration: 2,
    category: 'Morning',
    gradient: 'amber' as const,
  },
  {
    id: '2',
    title: 'Evening Reflection',
    description: 'Review your day with God',
    duration: 3,
    category: 'Evening',
    gradient: 'purple' as const,
  },
  {
    id: '3',
    title: 'Gratitude Prayer',
    description: 'Thank God for His blessings',
    duration: 2,
    category: 'Gratitude',
    gradient: 'teal' as const,
  },
  {
    id: '4',
    title: 'Prayer for Peace',
    description: 'Find calm in God\'s presence',
    duration: 2,
    category: 'Peace',
    gradient: 'blue' as const,
  },
  {
    id: '5',
    title: 'Daily Surrender',
    description: 'Give your worries to God',
    duration: 3,
    category: 'Morning',
    gradient: 'pink' as const,
  },
];

// Prayer tags for categorizing pause intents
export const prayerTags = [
  'stress',
  'gratitude',
  'focus',
  'anxiety',
  'joy',
  'peace',
  'strength',
  'guidance',
];

