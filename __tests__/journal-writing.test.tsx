/**
 * Writing during a prayer, and the entry surviving to the account.
 *
 * The screen used to render "Journal mode coming soon..." where the field now
 * is, so prayer_sessions.journal_entry — a column present since the first
 * migration — could never be filled by any route through the app. These tests
 * hold that path open: typed text reaches createPrayerSession, and an entry
 * interrupted part way through is not lost.
 */

import React from 'react';
import { render, fireEvent, waitFor, act } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

// --- Mocks ---

const mockReplace = jest.fn();

jest.mock('@/services/prayerInterruption', () => ({
  removeAppShield: jest.fn().mockResolvedValue(true),
}));

jest.mock('@/config/supabase', () => ({ supabase: { auth: {}, from: jest.fn() } }));

jest.mock('@/lib/database', () => ({
  createPrayerSession: jest.fn().mockResolvedValue({ id: 'session-1' }),
  updateUserStatsAfterPrayer: jest.fn().mockResolvedValue(undefined),
  getUserPrayerById: jest.fn().mockResolvedValue(null),
  getUserStats: jest.fn(),
  getTodaysPrayerSessions: jest.fn(),
  getPrayerSchedule: jest.fn(),
}));

jest.mock('@/store/usePrayerStore', () => ({
  usePrayerStore: () => ({
    hideLockScreen: jest.fn(),
    currentScheduleName: 'Morning Prayer',
    currentScheduleId: null,
    currentPrayerId: null,
    currentDuration: 0,
  }),
}));

jest.mock('@/store/useAuthStore', () => ({ useAuthStore: jest.fn() }));

jest.mock('expo-router', () => ({
  useRouter: () => ({ replace: mockReplace, back: jest.fn(), push: jest.fn() }),
}));

jest.mock('expo-linear-gradient', () => ({
  LinearGradient: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));

jest.mock('expo-keep-awake', () => ({
  activateKeepAwakeAsync: jest.fn().mockResolvedValue(undefined),
  deactivateKeepAwake: jest.fn(),
}));

import ActivePrayerScreen from '@/app/(modals)/active-prayer';
import { createPrayerSession } from '@/lib/database';
import { useAuthStore } from '@/store/useAuthStore';
import { useAppStore } from '@/store/useAppStore';
import { MINIMUM_PRAYER_SECONDS } from '@/lib/prayerSession';
import { draftKeyFor } from '@/lib/journal';

const mockUseAuthStore = useAuthStore as unknown as jest.Mock;

/** Moves past the minimum so the Amen button becomes usable. */
async function prayLongEnough() {
  await act(async () => {
    jest.advanceTimersByTime((MINIMUM_PRAYER_SECONDS + 1) * 1000);
  });
}

describe('writing during a prayer', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    await AsyncStorage.clear();
    mockUseAuthStore.mockReturnValue({ user: { id: 'user-123' } });
    useAppStore.setState({ currentPrayer: null, todaysPrayers: [] });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('offers a real field instead of a "coming soon" notice', () => {
    const { getByText, getByLabelText, queryByText } = render(<ActivePrayerScreen />);

    fireEvent.press(getByText('Journal'));

    expect(getByLabelText('Your reflection')).toBeTruthy();
    expect(queryByText(/coming soon/i)).toBeNull();
  });

  it('always asks a question, so the user is not facing a blank page', () => {
    const { getByText, getByPlaceholderText } = render(<ActivePrayerScreen />);

    fireEvent.press(getByText('Journal'));

    expect(getByPlaceholderText(/write as much or as little/i)).toBeTruthy();
  });

  it('saves what was written with the prayer', async () => {
    const { getByText, getByLabelText } = render(<ActivePrayerScreen />);

    fireEvent.press(getByText('Journal'));
    fireEvent.changeText(getByLabelText('Your reflection'), 'Help me put the phone down.');

    await prayLongEnough();
    fireEvent.press(getByText('Amen'));

    await waitFor(() => {
      expect(createPrayerSession).toHaveBeenCalledWith(
        'user-123',
        expect.objectContaining({ journalEntry: 'Help me put the phone down.' })
      );
    });
  });

  it('saves the tags the user chose, alongside the entry', async () => {
    const { getByText, getByLabelText } = render(<ActivePrayerScreen />);

    fireEvent.press(getByText('Journal'));
    fireEvent.changeText(getByLabelText('Your reflection'), 'Grateful today.');
    fireEvent.press(getByLabelText('Tag this reflection gratitude'));

    await prayLongEnough();
    fireEvent.press(getByText('Amen'));

    await waitFor(() => {
      expect(createPrayerSession).toHaveBeenCalledWith(
        'user-123',
        expect.objectContaining({ tags: ['gratitude'] })
      );
    });
  });

  /**
   * Someone can write first and finish in silence. The words are still theirs,
   * and a mode selector is not a decision about whether to keep them.
   */
  it('keeps the entry when the user switches back to another mode', async () => {
    const { getByText, getByLabelText } = render(<ActivePrayerScreen />);

    fireEvent.press(getByText('Journal'));
    fireEvent.changeText(getByLabelText('Your reflection'), 'Written then switched.');
    fireEvent.press(getByText('Silent'));

    await prayLongEnough();
    fireEvent.press(getByText('Amen'));

    await waitFor(() => {
      expect(createPrayerSession).toHaveBeenCalledWith(
        'user-123',
        expect.objectContaining({ journalEntry: 'Written then switched.' })
      );
    });
  });

  it('says so on the other modes, so switching does not look like it threw the entry away', () => {
    const { getByText, getByLabelText } = render(<ActivePrayerScreen />);

    fireEvent.press(getByText('Journal'));
    fireEvent.changeText(getByLabelText('Your reflection'), 'Still here.');
    fireEvent.press(getByText('Silent'));

    expect(getByText(/kept and will be saved/i)).toBeTruthy();
  });

  /** Whitespace is not an entry, and would show in the list as a blank card. */
  it('stores nothing when the field holds only whitespace', async () => {
    const { getByText, getByLabelText } = render(<ActivePrayerScreen />);

    fireEvent.press(getByText('Journal'));
    fireEvent.changeText(getByLabelText('Your reflection'), '    ');

    await prayLongEnough();
    fireEvent.press(getByText('Amen'));

    await waitFor(() => {
      expect(createPrayerSession).toHaveBeenCalledWith(
        'user-123',
        expect.objectContaining({ journalEntry: undefined, tags: [] })
      );
    });
  });
});

describe('an entry that gets interrupted', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    await AsyncStorage.clear();
    mockUseAuthStore.mockReturnValue({ user: { id: 'user-123' } });
    useAppStore.setState({ currentPrayer: null, todaysPrayers: [] });
  });

  /**
   * This screen appears *because* something interrupted the user, so they are
   * unusually likely to leave mid-sentence. Losing the writing once is enough
   * to stop someone writing again.
   */
  it('parks a draft on the device as the user types', async () => {
    jest.useFakeTimers();
    const started = new Date();
    useAppStore.setState({
      currentPrayer: {
        id: 'in-progress',
        startedAt: started,
        completedAt: null,
        duration: 0,
        triggeredBy: null,
        completed: false,
      },
    });

    const { getByText, getByLabelText } = render(<ActivePrayerScreen />);
    fireEvent.press(getByText('Journal'));
    fireEvent.changeText(getByLabelText('Your reflection'), 'Half a thought');

    await act(async () => {
      jest.advanceTimersByTime(1000);
    });

    const stored = await AsyncStorage.getItem(draftKeyFor(started));
    expect(stored).toContain('Half a thought');
    jest.useRealTimers();
  });

  it('brings the draft back when the prayer is reopened', async () => {
    const started = new Date();
    await AsyncStorage.setItem(
      draftKeyFor(started),
      JSON.stringify({ text: 'Picked up again', tags: ['struggle'] })
    );

    useAppStore.setState({
      currentPrayer: {
        id: 'in-progress',
        startedAt: started,
        completedAt: null,
        duration: 0,
        triggeredBy: null,
        completed: false,
      },
    });

    const { getByText, getByLabelText } = render(<ActivePrayerScreen />);
    fireEvent.press(getByText('Journal'));

    await waitFor(() => {
      expect(getByLabelText('Your reflection').props.value).toBe('Picked up again');
    });
  });

  it('ignores a draft that is not readable rather than failing the prayer', async () => {
    const started = new Date();
    await AsyncStorage.setItem(draftKeyFor(started), 'not json at all');

    useAppStore.setState({
      currentPrayer: {
        id: 'in-progress',
        startedAt: started,
        completedAt: null,
        duration: 0,
        triggeredBy: null,
        completed: false,
      },
    });

    const { getByText, getByLabelText } = render(<ActivePrayerScreen />);
    fireEvent.press(getByText('Journal'));

    await waitFor(() => {
      expect(getByLabelText('Your reflection').props.value).toBe('');
    });
  });
});
