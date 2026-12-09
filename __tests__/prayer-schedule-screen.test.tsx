/**
 * The prayer times screen edits through the same sheet Home adds with, and
 * what it saves reaches the database.
 */
import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

jest.mock('expo-router', () => ({ useRouter: () => ({ back: jest.fn() }) }));
jest.mock('@react-native-community/datetimepicker', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@/services/notificationService', () => ({
  syncPrayerScheduleItems: jest.fn().mockResolvedValue({}),
}));
jest.mock('@/services/iosScreenTime', () => ({ EMPTY_APP_SELECTION: {} }));

const morning = {
  id: 'row-1',
  name: 'Morning Prayer',
  time: '07:00',
  duration: 5,
  enabled: true,
  selectedPrayerId: 'p1',
};

const mockUpdate = jest.fn();
const mockDelete = jest.fn();
jest.mock('@/lib/database', () => ({
  getPrayerSchedule: jest.fn(async () => [morning]),
  getUserPrayers: jest.fn(async () => [{ id: 'p1', title: 'For my family' }]),
  createPrayerScheduleItem: jest.fn(),
  updatePrayerScheduleItem: (...args: unknown[]) => mockUpdate(...args),
  deletePrayerScheduleItem: (...args: unknown[]) => mockDelete(...args),
}));
const mockAuth = { user: { id: 'u1' } };
jest.mock('@/store/useAuthStore', () => ({
  useAuthStore: (selector: (state: unknown) => unknown) => selector(mockAuth),
}));

import PrayerScheduleScreen from '@/app/(modals)/prayer-schedule';
import { useAppStore } from '@/store/useAppStore';

const stored = () => useAppStore.getState().settings.prayerSchedule;

async function openEditor() {
  render(<PrayerScheduleScreen />);
  await act(async () => {});
  fireEvent.press(screen.getByLabelText('Edit Morning Prayer, 7:00 AM'));
}

beforeEach(() => {
  jest.clearAllMocks();
  mockUpdate.mockResolvedValue({});
  mockDelete.mockResolvedValue(undefined);
});

it('opens a prayer time filled in and saves the changes', async () => {
  await openEditor();
  expect(screen.getByText('Edit prayer time')).toBeTruthy();

  fireEvent.press(screen.getByLabelText('15 minutes'));
  fireEvent.press(screen.getByLabelText('Read None'));
  await act(async () => {
    fireEvent.press(screen.getByLabelText('Save this prayer time'));
  });

  expect(mockUpdate).toHaveBeenCalledWith('row-1', {
    name: 'Morning Prayer',
    time: '07:00',
    duration: 15,
    enabled: true,
    // Carried on every save so an existing prayer time keeps reminding.
    reminderEnabled: true,
    selectedPrayerId: '',
  });
  expect(stored()).toHaveLength(1);
  expect(stored()[0].duration).toBe(15);
});

it('keeps the sheet open and says so when the save fails', async () => {
  mockUpdate.mockRejectedValue(new Error('offline'));
  jest.spyOn(console, 'error').mockImplementation(() => {});
  await openEditor();

  await act(async () => {
    fireEvent.press(screen.getByLabelText('Save this prayer time'));
  });

  expect(screen.getByText(/Could not save this prayer time/)).toBeTruthy();
});

it('deletes only after the user confirms', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await openEditor();

  fireEvent.press(screen.getByLabelText('Delete this prayer time'));
  expect(mockDelete).not.toHaveBeenCalled();

  await act(async () => {
    alert.mock.calls[0][2]?.[1].onPress?.();
  });

  expect(mockDelete).toHaveBeenCalledWith('row-1');
  expect(stored()).toHaveLength(0);
});

it('switches a prayer time off', async () => {
  render(<PrayerScheduleScreen />);
  await act(async () => {});

  await act(async () => {
    fireEvent(screen.getByLabelText('Morning Prayer on'), 'valueChange', false);
  });

  expect(mockUpdate).toHaveBeenCalledWith('row-1', { enabled: false });
  expect(stored()[0].enabled).toBe(false);
});

/**
 * Silencing one prayer time.
 *
 * Not the card's switch: that one also drives app blocking, so using it to stop
 * the 7am notification would stop the 7am block too. The sheet's reminder
 * switch leaves the apps paused and only stops the notification.
 */
it('saves a prayer time as silent while leaving the prayer itself on', async () => {
  await openEditor();

  fireEvent(screen.getByLabelText('Reminder for this prayer time'), 'valueChange', false);
  await act(async () => {
    fireEvent.press(screen.getByLabelText('Save this prayer time'));
  });

  expect(mockUpdate).toHaveBeenCalledWith(
    'row-1',
    expect.objectContaining({ reminderEnabled: false, enabled: true })
  );
});

it('says what a silent prayer time still does', async () => {
  await openEditor();

  expect(screen.getByText('Notify me at this time')).toBeTruthy();

  fireEvent(screen.getByLabelText('Reminder for this prayer time'), 'valueChange', false);

  expect(screen.getByText(/Silent — still pauses your apps/)).toBeTruthy();
});
