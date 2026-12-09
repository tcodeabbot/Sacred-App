/** The Bible tab: reading, moving between chapters, switching translation. */
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
  useFocusEffect: (callback: () => unknown) => {
    require('react').useEffect(() => callback(), [callback]);
  },
}));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));

const mockAuth: { user: { id: string } | null } = { user: { id: 'user-1' } };
jest.mock('@/store/useAuthStore', () => ({
  useAuthStore: (selector: (state: unknown) => unknown) => selector(mockAuth),
}));

const mockTranslations = jest.fn();
const mockChapter = jest.fn();
const mockSave = jest.fn();
jest.mock('@/services/bibleApi', () => ({
  BibleError: class extends Error {
    reason: string;
    constructor(mockReason: string) {
      super(mockReason);
      this.reason = mockReason;
    }
  },
  getBibleTranslations: () => mockTranslations(),
  getBibleBooks: async () => [
    {
      id: 'JHN',
      name: 'John',
      chapters: [
        { id: 'JHN.1', number: '1' },
        { id: 'JHN.2', number: '2' },
      ],
    },
  ],
  getBibleChapter: (...args: unknown[]) => mockChapter(...args),
  loadReadingPosition: async () => ({ bibleId: 'niv', chapterId: 'JHN.1' }),
  saveReadingPosition: (...args: unknown[]) => mockSave(...args),
}));

import BibleScreen from '@/app/(tabs)/bible';

const chapter = (number: number) => ({
  id: `JHN.${number}`,
  reference: `John ${number}`,
  content: [
    {
      type: 'tag',
      name: 'para',
      attrs: { style: 'p' },
      items: [{ type: 'text', text: `Words of chapter ${number}` }],
    },
  ],
  copyright: `Copyright notice ${number}`,
  previousId: number > 1 ? `JHN.${number - 1}` : null,
  nextId: number < 2 ? `JHN.${number + 1}` : null,
});

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth.user = { id: 'user-1' };
  mockTranslations.mockResolvedValue([
    { id: 'niv', abbreviation: 'NIV', name: 'New International Version' },
    { id: 'nkjv', abbreviation: 'NKJV', name: 'New King James Version' },
  ]);
  mockChapter.mockImplementation(async (_bible: string, id: string) =>
    chapter(Number(id.split('.')[1]))
  );
});

it('opens a chapter with its copyright and the API.Bible credit', async () => {
  render(<BibleScreen />);

  expect(await screen.findByText(/Words of chapter 1/)).toBeTruthy();
  expect(screen.getByText('Copyright notice 1')).toBeTruthy();
  expect(screen.getByText(/API\.Bible/)).toBeTruthy();
});

it('moves to the next chapter and remembers it', async () => {
  render(<BibleScreen />);
  await screen.findByText(/Words of chapter 1/);

  fireEvent.press(screen.getByLabelText('Next chapter'));

  expect(await screen.findByText(/Words of chapter 2/)).toBeTruthy();
  expect(mockSave).toHaveBeenLastCalledWith({ bibleId: 'niv', chapterId: 'JHN.2' });
});

it('switches translation and stays on the same chapter', async () => {
  render(<BibleScreen />);
  await screen.findByText(/Words of chapter 1/);

  fireEvent.press(screen.getByLabelText('Translation, NIV'));
  fireEvent.press(screen.getByText('New King James Version'));

  await waitFor(() => expect(mockChapter).toHaveBeenLastCalledWith('nkjv', 'JHN.1'));
});

it('picks a book and chapter', async () => {
  render(<BibleScreen />);
  await screen.findByText(/Words of chapter 1/);

  fireEvent.press(screen.getByLabelText('Choose book and chapter'));
  fireEvent.press(screen.getByText('John'));
  fireEvent.press(screen.getByLabelText('John chapter 2'));

  expect(await screen.findByText(/Words of chapter 2/)).toBeTruthy();
});

it('says so when the Bible is not set up, and can retry', async () => {
  const { BibleError } = jest.requireMock('@/services/bibleApi');
  mockTranslations.mockRejectedValueOnce(new BibleError('not_configured'));
  render(<BibleScreen />);

  expect(await screen.findByText(/not available yet/i)).toBeTruthy();
  fireEvent.press(screen.getByText('Try again'));

  expect(await screen.findByText(/Words of chapter 1/)).toBeTruthy();
});

it('asks a signed-out visitor to sign in, without requesting anything', () => {
  mockAuth.user = null;
  render(<BibleScreen />);

  expect(screen.getByText(/sign in to read/i)).toBeTruthy();
  expect(mockTranslations).not.toHaveBeenCalled();
});

it('retries the chapter that failed, not the one before it', async () => {
  render(<BibleScreen />);
  await screen.findByText(/Words of chapter 1/);

  mockChapter.mockRejectedValueOnce(new Error('offline'));
  fireEvent.press(screen.getByLabelText('Next chapter'));
  fireEvent.press(await screen.findByText('Try again'));

  expect(await screen.findByText(/Words of chapter 2/)).toBeTruthy();
});
