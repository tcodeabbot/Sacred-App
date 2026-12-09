/**
 * The JS side of the blocked-app icons.
 *
 * Everything visible is drawn by iOS inside a native view, so there is nothing
 * here to assert about icons or names — the app never sees either. What can go
 * wrong is the degradation: on Android, on the Simulator, in Expo Go, or in any
 * build without the Screen Time plugin the native view does not exist, and
 * requireNativeComponent would hand back a view that renders as a red box.
 * Showing nothing is correct; a red box on Home is not.
 */
import React from 'react';
import { render } from '@testing-library/react-native';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));

describe('without the native view', () => {
  /**
   * The jest environment has no native view managers, which is exactly the
   * Simulator and Expo Go case.
   */
  it('reports itself unavailable', () => {
    const { isBlockedAppIconsAvailable } = require('@/components/home/BlockedAppIcons');

    expect(isBlockedAppIconsAvailable).toBe(false);
  });

  it('renders nothing rather than a broken native view', () => {
    const { BlockedAppIcons } = require('@/components/home/BlockedAppIcons');
    const { toJSON } = render(<BlockedAppIcons />);

    expect(toJSON()).toBeNull();
  });

  it('never claims apps were found, so a caller keeps its own fallback', () => {
    const { BlockedAppIcons } = require('@/components/home/BlockedAppIcons');
    const onAvailabilityChange = jest.fn();

    render(<BlockedAppIcons onAvailabilityChange={onAvailabilityChange} />);

    expect(onAvailabilityChange).not.toHaveBeenCalled();
  });
});

describe('the protection card it sits in', () => {
  function renderCard(pausedCount: number) {
    const { ProtectionCard } = require('@/components/home/ProtectionCard');

    return render(
      <ProtectionCard
        summary={{ pausedCount, interruptsToday: 2, minutesToday: 15 }}
        onPress={() => {}}
      />
    );
  }

  /**
   * The count is the source of truth. The icons are an addition to it, because
   * they need a physical iPhone and would otherwise leave the card blank.
   */
  it('still shows the count when the icons cannot render', () => {
    const { getByText } = renderCard(3);

    expect(getByText('3')).toBeTruthy();
    expect(getByText('apps paused')).toBeTruthy();
  });

  it('does not caption icons that are not there', () => {
    const { queryByText } = renderCard(3);

    expect(queryByText(/pause when you pray/i)).toBeNull();
  });

  it('asks for a selection when nothing is paused', () => {
    const { getByText } = renderCard(0);

    expect(getByText(/Choose the apps that should pause/i)).toBeTruthy();
  });
});
