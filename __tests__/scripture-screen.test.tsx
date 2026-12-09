/**
 * The scripture screen, at /(modals)/scripture.
 *
 * Home's verse of the day used to be a dead end: it expanded to show a
 * reflection and went nowhere, so the verse could not be read in full, kept,
 * written about, or compared with the others — and the "others" were five more
 * verses.
 */

import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { Alert, Share } from 'react-native';

// --- Mocks ---

const mockPush = jest.fn();

jest.mock('@/config/supabase', () => ({ supabase: { auth: {}, from: jest.fn() } }));

jest.mock('@/lib/database', () => ({
  getScriptureFavorites: jest.fn().mockResolvedValue([]),
  addScriptureFavorite: jest.fn().mockResolvedValue(undefined),
  removeScriptureFavorite: jest.fn().mockResolvedValue(undefined),
  createScriptureReflection: jest.fn().mockResolvedValue({ id: 'reflection-1' }),
}));

jest.mock('@/store/useAuthStore', () => ({ useAuthStore: jest.fn() }));

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, back: jest.fn(), replace: jest.fn() }),
  useFocusEffect: (callback: () => void | (() => void)) => {
    const React = require('react');
    React.useEffect(callback, []);
  },
}));

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));

import ScriptureScreen from '@/app/(modals)/scripture';
import {
  addScriptureFavorite,
  createScriptureReflection,
  getScriptureFavorites,
  removeScriptureFavorite,
} from '@/lib/database';
import { useAuthStore } from '@/store/useAuthStore';
import { scriptures } from '@/constants/scriptures';
import { getDailyScripture } from '@/lib/home';

const mockUseAuthStore = useAuthStore as unknown as jest.Mock;
const mockGetFavorites = getScriptureFavorites as jest.Mock;

const today = getDailyScripture(new Date());

describe('the verse of the day', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetFavorites.mockResolvedValue([]);
    mockUseAuthStore.mockImplementation((selector: (state: unknown) => unknown) =>
      selector({ user: { id: 'user-123' } })
    );
  });

  it('shows the verse in full, with its reference and translation', () => {
    const { getByText } = render(<ScriptureScreen />);

    expect(getByText(`${today.reference} · ${today.translation}`)).toBeTruthy();
  });

  it('keeps the verse when the heart is tapped', async () => {
    const { getByLabelText } = render(<ScriptureScreen />);

    fireEvent.press(getByLabelText('Save this verse'));

    await waitFor(() => {
      expect(addScriptureFavorite).toHaveBeenCalledWith(
        'user-123',
        expect.objectContaining({ id: today.id })
      );
    });
  });

  it('releases a verse that was already kept', async () => {
    mockGetFavorites.mockResolvedValue([
      { scriptureId: today.id, text: today.text, reference: today.reference, createdAt: new Date() },
    ]);

    const { getByLabelText } = render(<ScriptureScreen />);

    await waitFor(() => expect(getByLabelText('Remove this verse from saved')).toBeTruthy());
    fireEvent.press(getByLabelText('Remove this verse from saved'));

    await waitFor(() => {
      expect(removeScriptureFavorite).toHaveBeenCalledWith('user-123', today.id);
    });
  });

  /**
   * scripture_reflections has existed since the first migration, with read and
   * write functions and no caller anywhere. This is the caller.
   */
  it('saves a reflection on the verse', async () => {
    const { getByLabelText } = render(<ScriptureScreen />);

    fireEvent.changeText(
      getByLabelText('Your reflection on this verse'),
      'This is what it says to me.'
    );
    fireEvent.press(getByLabelText('Save your reflection on this verse'));

    await waitFor(() => {
      expect(createScriptureReflection).toHaveBeenCalledWith(
        'user-123',
        expect.objectContaining({
          scriptureId: today.id,
          reflection: 'This is what it says to me.',
        })
      );
    });
  });

  it('will not save an empty reflection', () => {
    const { getByLabelText } = render(<ScriptureScreen />);

    fireEvent.press(getByLabelText('Save your reflection on this verse'));

    expect(createScriptureReflection).not.toHaveBeenCalled();
  });

  it('shares the verse with its reference attached', async () => {
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' } as never);

    const { getByLabelText } = render(<ScriptureScreen />);
    fireEvent.press(getByLabelText('Share this verse'));

    await waitFor(() => {
      expect(share).toHaveBeenCalledWith(
        expect.objectContaining({ message: expect.stringContaining(today.reference) })
      );
    });

    share.mockRestore();
  });

  it('leads through to the journal', () => {
    const { getByLabelText } = render(<ScriptureScreen />);

    fireEvent.press(getByLabelText('Open your reflections'));

    expect(mockPush).toHaveBeenCalledWith('/(modals)/journal');
  });

  it('asks the user to sign in rather than silently dropping a saved verse', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    mockUseAuthStore.mockImplementation((selector: (state: unknown) => unknown) =>
      selector({ user: null })
    );

    const { getByLabelText } = render(<ScriptureScreen />);
    fireEvent.press(getByLabelText('Save this verse'));

    expect(alert).toHaveBeenCalledWith(
      expect.stringMatching(/sign in to save/i),
      expect.any(String)
    );
    expect(addScriptureFavorite).not.toHaveBeenCalled();

    alert.mockRestore();
  });
});

describe('the library', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetFavorites.mockResolvedValue([]);
    mockUseAuthStore.mockImplementation((selector: (state: unknown) => unknown) =>
      selector({ user: { id: 'user-123' } })
    );
  });

  it('says how many verses there are to read', () => {
    const { getByLabelText, getByText } = render(<ScriptureScreen />);

    fireEvent.press(getByLabelText('Show library'));

    expect(getByText(`${scriptures.length} of ${scriptures.length} verses`)).toBeTruthy();
  });

  it('narrows the library as the user searches', () => {
    const { getByLabelText, getByText } = render(<ScriptureScreen />);

    fireEvent.press(getByLabelText('Show library'));
    fireEvent.changeText(getByLabelText('Search verses'), 'Psalm 46');

    expect(getByText(/1 of \d+ verses/)).toBeTruthy();
  });

  it('narrows the library by theme', () => {
    const { getByLabelText, getByText } = render(<ScriptureScreen />);

    fireEvent.press(getByLabelText('Show library'));
    fireEvent.press(getByLabelText('Show verses about anxiety'));

    const expected = scriptures.filter((verse) => verse.theme === 'anxiety').length;
    expect(getByText(`${expected} of ${scriptures.length} verses`)).toBeTruthy();
  });

  it('explains the Saved tab rather than looking broken when nothing is saved', () => {
    const { getByLabelText, getByText } = render(<ScriptureScreen />);

    fireEvent.press(getByLabelText('Show saved'));

    expect(getByText(/no saved verses yet/i)).toBeTruthy();
  });

  it('lists only the saved verses on the Saved tab', async () => {
    mockGetFavorites.mockResolvedValue([
      {
        scriptureId: 'ps-23-1',
        text: 'The LORD is my shepherd; I shall not want.',
        reference: 'Psalm 23:1',
        createdAt: new Date(),
      },
    ]);

    const { getByLabelText, getByText } = render(<ScriptureScreen />);

    await waitFor(() => expect(getByLabelText('Show saved')).toBeTruthy());
    fireEvent.press(getByLabelText('Show saved'));

    await waitFor(() => expect(getByText('1 saved')).toBeTruthy());
  });
});
