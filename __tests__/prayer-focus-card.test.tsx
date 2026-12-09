/**
 * The Home focus card.
 *
 * The card is the first thing on Home, and a missed prayer used to take it over
 * completely: with a 7am prayer unprayed it read "Missed · Morning Prayer" from
 * 7:30 until midnight, chose the OLDEST miss so it went staler every hour, and
 * never mentioned the 10pm prayer the user could still keep.
 */

import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';

jest.mock('expo-linear-gradient', () => ({
  LinearGradient: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));

import { PrayerFocusCard } from '@/components/home/PrayerFocusCard';
import { Focus, ScheduledPrayer } from '@/lib/home';

function scheduled(name: string, minutes: number): ScheduledPrayer {
  return {
    item: { id: name, name, time: '00:00', duration: 5, enabled: true },
    minutes,
    session: null,
    status: 'missed',
  };
}

const noop = () => {};

function renderCard(focus: Focus) {
  return render(
    <PrayerFocusCard focus={focus} onPray={noop} onEditSchedule={noop} onResume={noop} />
  );
}

describe('a missed prayer', () => {
  const missedWithNext: Focus = {
    kind: 'missed',
    prayer: scheduled('Morning Prayer', 7 * 60),
    missedCount: 2,
    next: { prayer: scheduled('Night Prayer', 22 * 60 + 30), minutesUntil: 31 },
  };

  it('still leads the card, so the nudge is not lost', () => {
    const { getByText } = renderCard(missedWithNext);

    expect(getByText('Morning Prayer')).toBeTruthy();
    expect(getByText(/set for 7:00 AM/i)).toBeTruthy();
  });

  it('shows the next prayer underneath, with its time and countdown', () => {
    const { getByText } = renderCard(missedWithNext);

    expect(getByText(/Next: Night Prayer/)).toBeTruthy();
    expect(getByText(/10:30 PM/)).toBeTruthy();
    expect(getByText(/in 31m/)).toBeTruthy();
  });

  it('says how much of the day was missed rather than naming only one', () => {
    const { getByText } = renderCard(missedWithNext);

    expect(getByText(/MISSED · 2 TODAY/i)).toBeTruthy();
  });

  it('does not say "1 today" when only one prayer was missed', () => {
    const { getByText, queryByText } = renderCard({ ...missedWithNext, missedCount: 1 });

    expect(getByText('MISSED')).toBeTruthy();
    expect(queryByText(/1 TODAY/i)).toBeNull();
  });

  it('omits the next line once nothing is left today', () => {
    const { queryByText } = renderCard({ ...missedWithNext, next: null });

    expect(queryByText(/^Next:/)).toBeNull();
  });

  it('reads the next line as a sentence for a screen reader', () => {
    const { getByLabelText } = renderCard(missedWithNext);

    expect(getByLabelText('Next prayer: Night Prayer at 10:30 PM, in 31m')).toBeTruthy();
  });
});

describe('the other states', () => {
  it('names the next prayer when nothing is overdue', () => {
    const { getByText } = renderCard({
      kind: 'upcoming',
      prayer: scheduled('Noon Prayer', 12 * 60),
      minutesUntil: 45,
    });

    expect(getByText('NEXT')).toBeTruthy();
    expect(getByText('Noon Prayer')).toBeTruthy();
  });

  it('asks for a schedule when there is none, and offers no edit shortcut', () => {
    const { getByText, queryByLabelText } = renderCard({ kind: 'no-schedule' });

    expect(getByText('No prayer times yet')).toBeTruthy();
    expect(queryByLabelText('Edit prayer times')).toBeNull();
  });

  it('offers a return to a prayer already running', () => {
    const onResume = jest.fn();
    const { getByLabelText } = render(
      <PrayerFocusCard
        focus={{ kind: 'in-session', startedAt: new Date(), elapsedSeconds: 65 }}
        onPray={noop}
        onEditSchedule={noop}
        onResume={onResume}
      />
    );

    fireEvent.press(getByLabelText('Return to prayer'));
    expect(onResume).toHaveBeenCalled();
  });

  it('starts the missed prayer when the action is tapped', () => {
    const onPray = jest.fn();
    const { getByLabelText } = render(
      <PrayerFocusCard
        focus={{
          kind: 'missed',
          prayer: scheduled('Morning Prayer', 420),
          missedCount: 1,
          next: null,
        }}
        onPray={onPray}
        onEditSchedule={noop}
        onResume={noop}
      />
    );

    fireEvent.press(getByLabelText('Pray it now'));
    expect(onPray).toHaveBeenCalled();
  });
});
