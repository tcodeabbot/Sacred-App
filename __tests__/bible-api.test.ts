/** The app's client: it caches, and never shows text older than the terms allow. */
import AsyncStorage from '@react-native-async-storage/async-storage';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

const mockInvoke = jest.fn();
jest.mock('@/config/supabase', () => ({
  supabase: { functions: { invoke: (...args: unknown[]) => mockInvoke(...args) } },
}));

import { CACHE_MAX_AGE_MS, getBibleChapter } from '@/services/bibleApi';

const chapter = {
  id: 'JHN.3',
  reference: 'John 3',
  content: [],
  copyright: 'c',
  previousId: null,
  nextId: null,
};

beforeEach(async () => {
  await AsyncStorage.clear();
  mockInvoke.mockReset().mockResolvedValue({ data: chapter, error: null });
  jest.restoreAllMocks();
});

it('asks once, then reads the saved copy', async () => {
  await getBibleChapter('b', 'JHN.3');
  const again = await getBibleChapter('b', 'JHN.3');

  expect(again.reference).toBe('John 3');
  expect(mockInvoke).toHaveBeenCalledTimes(1);
});

it('fetches again once the saved copy is too old, and does not fall back to it', async () => {
  const now = jest.spyOn(Date, 'now').mockReturnValue(1_000);
  await getBibleChapter('b', 'JHN.3');

  now.mockReturnValue(1_000 + CACHE_MAX_AGE_MS + 1);
  mockInvoke.mockResolvedValue({ data: null, error: new Error('offline') });

  await expect(getBibleChapter('b', 'JHN.3')).rejects.toThrow();
  expect(mockInvoke).toHaveBeenCalledTimes(2);
});

it('keeps the age limit inside the 30 days the terms give', () => {
  expect(CACHE_MAX_AGE_MS).toBeLessThanOrEqual(30 * 24 * 60 * 60 * 1000);
});
