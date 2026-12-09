/**
 * Reading reflections back, and editing or deleting one.
 *
 * The journal only means anything if the writing can be found again: an entry
 * box feeding a column no screen reads would be worse than no journal at all,
 * because the app would ask people for private words and then swallow them.
 */

import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { Alert, Share } from 'react-native';

// --- Mocks ---

const mockPush = jest.fn();
const mockBack = jest.fn();

jest.mock('@/config/supabase', () => ({ supabase: { auth: {}, from: jest.fn() } }));

jest.mock('@/lib/database', () => ({
  JOURNAL_PAGE_SIZE: 25,
  getJournalEntries: jest.fn(),
  getJournalEntry: jest.fn(),
  updateJournalEntry: jest.fn().mockResolvedValue(undefined),
  deleteJournalEntry: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('@/store/useAuthStore', () => ({ useAuthStore: jest.fn() }));

let mockParams: { sessionId?: string } = {};

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, back: mockBack, replace: jest.fn() }),
  useFocusEffect: (callback: () => void | (() => void)) => {
    const React = require('react');
    React.useEffect(callback, []);
  },
  useLocalSearchParams: () => mockParams,
}));

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));

import JournalScreen from '@/app/(modals)/journal';
import JournalEntryScreen from '@/app/(modals)/journal-entry';
import {
  deleteJournalEntry,
  getJournalEntries,
  getJournalEntry,
  updateJournalEntry,
} from '@/lib/database';
import { useAuthStore } from '@/store/useAuthStore';

const mockUseAuthStore = useAuthStore as unknown as jest.Mock;
const mockGetEntries = getJournalEntries as jest.Mock;
const mockGetEntry = getJournalEntry as jest.Mock;

const december = {
  id: 'session-dec',
  startedAt: new Date(2026, 11, 8, 7, 4),
  duration: 300,
  triggeredBy: 'Morning Prayer',
  mode: 'written' as const,
  text: 'Grateful for the quiet this morning.',
  tags: ['gratitude'],
};

const november = {
  id: 'session-nov',
  startedAt: new Date(2026, 10, 20, 21, 0),
  duration: 180,
  triggeredBy: 'Night Prayer',
  mode: 'written' as const,
  text: 'Struggling to let this go.',
  tags: ['struggle'],
};

describe('the reflections list', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseAuthStore.mockImplementation((selector: (state: unknown) => unknown) =>
      selector({ user: { id: 'user-123' } })
    );
    mockGetEntries.mockResolvedValue([december, november]);
  });

  it('shows what the user wrote, under the month they wrote it', async () => {
    const { getByText } = render(<JournalScreen />);

    await waitFor(() => {
      expect(getByText('Grateful for the quiet this morning.')).toBeTruthy();
    });

    expect(getByText('Struggling to let this go.')).toBeTruthy();
    expect(getByText(/December 2026/i)).toBeTruthy();
    expect(getByText(/November 2026/i)).toBeTruthy();
  });

  it('says what prompted each prayer, so an entry has its context', async () => {
    const { getByText } = render(<JournalScreen />);

    await waitFor(() => expect(getByText('Morning Prayer')).toBeTruthy());
    expect(getByText('Night Prayer')).toBeTruthy();
  });

  it('narrows the list as the user searches', async () => {
    const { getByLabelText, getByText, queryByText } = render(<JournalScreen />);

    await waitFor(() => expect(getByText('Grateful for the quiet this morning.')).toBeTruthy());

    fireEvent.changeText(getByLabelText('Search your reflections'), 'struggling');

    expect(getByText('Struggling to let this go.')).toBeTruthy();
    expect(queryByText('Grateful for the quiet this morning.')).toBeNull();
  });

  it('narrows the list by tag', async () => {
    const { getByLabelText, getByText, queryByText } = render(<JournalScreen />);

    await waitFor(() => expect(getByText('Grateful for the quiet this morning.')).toBeTruthy());

    fireEvent.press(getByLabelText('Show reflections tagged gratitude'));

    expect(getByText('Grateful for the quiet this morning.')).toBeTruthy();
    expect(queryByText('Struggling to let this go.')).toBeNull();
  });

  it('says plainly when a search matches nothing', async () => {
    const { getByLabelText, getByText } = render(<JournalScreen />);

    await waitFor(() => expect(getByText('Grateful for the quiet this morning.')).toBeTruthy());

    fireEvent.changeText(getByLabelText('Search your reflections'), 'zzzz');

    expect(getByText(/nothing matches that/i)).toBeTruthy();
  });

  it('explains how to start one when nothing has been written', async () => {
    mockGetEntries.mockResolvedValue([]);

    const { getByText } = render(<JournalScreen />);

    await waitFor(() => expect(getByText(/nothing written yet/i)).toBeTruthy());
    expect(getByText(/choose journal during a prayer/i)).toBeTruthy();
  });

  it('opens the entry that was tapped', async () => {
    const { getByText, getAllByLabelText } = render(<JournalScreen />);

    await waitFor(() => expect(getByText('Grateful for the quiet this morning.')).toBeTruthy());

    // The newest entry is first; there is deliberately one card per reflection.
    fireEvent.press(getAllByLabelText(/Reflection from/i)[0]);

    expect(mockPush).toHaveBeenCalledWith(
      expect.objectContaining({ params: { sessionId: 'session-dec' } })
    );
  });

  it('hands the whole journal to the share sheet on request', async () => {
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' } as never);

    const { getByLabelText, getByText } = render(<JournalScreen />);
    await waitFor(() => expect(getByText('Grateful for the quiet this morning.')).toBeTruthy());

    fireEvent.press(getByLabelText('Export your reflections'));

    await waitFor(() => {
      expect(share).toHaveBeenCalledWith(
        expect.objectContaining({ message: expect.stringContaining('Grateful for the quiet') })
      );
    });

    share.mockRestore();
  });

  it('reads nothing and claims nothing when nobody is signed in', async () => {
    mockUseAuthStore.mockImplementation((selector: (state: unknown) => unknown) =>
      selector({ user: null })
    );

    const { getByText } = render(<JournalScreen />);

    await waitFor(() => expect(getByText(/nothing written yet/i)).toBeTruthy());
    expect(mockGetEntries).not.toHaveBeenCalled();
  });

  it('says so rather than showing an empty journal when the read fails', async () => {
    mockGetEntries.mockRejectedValue(new Error('offline'));

    const { getByText } = render(<JournalScreen />);

    await waitFor(() => expect(getByText(/could not read your reflections/i)).toBeTruthy());
  });
});

describe('one reflection', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockParams = { sessionId: 'session-dec' };
    mockGetEntry.mockResolvedValue(december);
  });

  it('shows the words, the date and how long the prayer ran', async () => {
    const { getByText } = render(<JournalEntryScreen />);

    await waitFor(() => expect(getByText(december.text)).toBeTruthy());
    expect(getByText(/5 mins in prayer/i)).toBeTruthy();
    expect(getByText(/Morning Prayer/)).toBeTruthy();
  });

  it('saves an edit', async () => {
    const { getByText, getByLabelText } = render(<JournalEntryScreen />);

    await waitFor(() => expect(getByText(december.text)).toBeTruthy());

    fireEvent.press(getByLabelText('Edit this reflection'));
    fireEvent.changeText(getByLabelText('Your reflection'), 'Corrected afterwards.');
    fireEvent.press(getByLabelText('Save this reflection'));

    await waitFor(() => {
      expect(updateJournalEntry).toHaveBeenCalledWith('session-dec', {
        text: 'Corrected afterwards.',
        tags: ['gratitude'],
      });
    });
  });

  /**
   * The prayer really happened. Deleting words must not quietly take a day off
   * someone's streak as the price.
   */
  it('asks before deleting, and promises the prayer and streak are kept', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});

    const { getByText, getByLabelText } = render(<JournalEntryScreen />);
    await waitFor(() => expect(getByText(december.text)).toBeTruthy());

    fireEvent.press(getByLabelText('Delete this reflection'));

    expect(alert).toHaveBeenCalledWith(
      expect.stringMatching(/delete this reflection/i),
      expect.stringMatching(/streak, are kept/i),
      expect.any(Array)
    );
    expect(deleteJournalEntry).not.toHaveBeenCalled();

    alert.mockRestore();
  });

  it('deletes once the user confirms', async () => {
    const alert = jest
      .spyOn(Alert, 'alert')
      .mockImplementation((_title, _body, buttons) => {
        const destructive = (buttons ?? []).find((button) => button.style === 'destructive');
        void destructive?.onPress?.();
      });

    const { getByText, getByLabelText } = render(<JournalEntryScreen />);
    await waitFor(() => expect(getByText(december.text)).toBeTruthy());

    fireEvent.press(getByLabelText('Delete this reflection'));

    await waitFor(() => expect(deleteJournalEntry).toHaveBeenCalledWith('session-dec'));
    expect(mockBack).toHaveBeenCalled();

    alert.mockRestore();
  });

  it('treats emptying the entry as a deletion, and asks first', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});

    const { getByText, getByLabelText } = render(<JournalEntryScreen />);
    await waitFor(() => expect(getByText(december.text)).toBeTruthy());

    fireEvent.press(getByLabelText('Edit this reflection'));
    fireEvent.changeText(getByLabelText('Your reflection'), '   ');
    fireEvent.press(getByLabelText('Save this reflection'));

    expect(alert).toHaveBeenCalledWith(
      expect.stringMatching(/delete this reflection/i),
      expect.any(String),
      expect.any(Array)
    );
    expect(updateJournalEntry).not.toHaveBeenCalled();

    alert.mockRestore();
  });

  it('says so rather than showing a blank screen when the entry is gone', async () => {
    mockGetEntry.mockResolvedValue(null);

    const { getByText } = render(<JournalEntryScreen />);

    await waitFor(() => expect(getByText(/could not be found/i)).toBeTruthy());
  });
});
