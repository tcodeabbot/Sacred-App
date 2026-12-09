/**
 * Prayer reminders are registered only while the user wants them.
 *
 * notificationsEnabled is a preference about reminders, not about the prayer
 * schedule: the schedule still blocks apps and still drives Home when
 * reminders are off. lib/settings' notificationScheduleFor is where that
 * distinction lives, and the store already goes through it - but the root
 * layout re-registers reminders on every prayerSchedule change, so a call site
 * there that passes the raw schedule hands the preference back to whoever last
 * edited the schedule. Adding a prayer time from Home changes the schedule, so
 * that path is now one tap away.
 */
import fs from 'fs';
import path from 'path';
import { notificationScheduleFor } from '@/lib/settings';
import { REMINDER_SETTING_KEYS, affectsReminders } from '@/lib/reminders';

const ROOT = path.join(__dirname, '..');

/** Every `syncPrayerScheduleItems(...)` call in a file, imports excluded. */
function schedulerCalls(source: string): string[] {
  return source.match(/syncPrayerScheduleItems\([^)]*\)/g) ?? [];
}

describe('notificationScheduleFor', () => {
  it('registers nothing while the user has reminders switched off', () => {
    expect(
      notificationScheduleFor({
        notificationsEnabled: false,
        prayerSchedule: [
          { id: '1', name: 'Morning Prayer', time: '07:00', duration: 5, enabled: true },
        ],
      })
    ).toEqual([]);
  });
});

describe('the root layout', () => {
  it('asks notificationScheduleFor what to register, never the raw schedule', () => {
    const calls = schedulerCalls(fs.readFileSync(path.join(ROOT, 'app', '_layout.tsx'), 'utf8'));

    expect(calls.length).toBeGreaterThan(0);
    for (const call of calls) {
      expect(call).toMatch(/notificationScheduleFor/);
    }
  });
});

describe('the app store', () => {
  it('asks notificationScheduleFor what to register too', () => {
    const calls = schedulerCalls(
      fs.readFileSync(path.join(ROOT, 'store', 'useAppStore.ts'), 'utf8')
    );

    expect(calls.length).toBeGreaterThan(0);
    for (const call of calls) {
      expect(call).toMatch(/notificationScheduleFor/);
    }
  });
});

/**
 * A reminder setting that reschedules nothing.
 *
 * The effect in app/_layout.tsx is the only place reminders are registered,
 * and it re-runs from a dependency array. A setting notificationScheduleFor
 * reads but the array omits looks like it saved — the row shows the new value —
 * while the notifications on the phone keep the old one until something else
 * happens to change the schedule.
 */
describe('the reminder effect re-runs for every setting it reads', () => {
  const layout = fs.readFileSync(path.join(ROOT, 'app', '_layout.tsx'), 'utf8');

  /** The dependency array of the effect that calls syncPrayerScheduleItems. */
  const deps = (() => {
    const effect = /syncPrayerScheduleItems\(notificationScheduleFor\(settings\)\);[\s\S]*?\}, \[([\s\S]*?)\]\);/.exec(
      layout
    );
    if (!effect) throw new Error('the reminder sync effect was not found in app/_layout.tsx');

    return effect[1];
  })();

  // From the same constant the store and the effect use, so a new reminder
  // setting cannot be added without both places being forced to notice.
  it.each(REMINDER_SETTING_KEYS.filter((key) => key !== 'prayerSchedule'))(
    'reschedules when %s changes',
    (setting) => {
      expect(deps).toContain(`settings.${setting}`);
    }
  );

  it('reschedules when the prayer schedule itself changes', () => {
    expect(deps).toContain('settings.prayerSchedule');
  });
});

/**
 * The store's own resync, which is the immediate path when a row is tapped.
 *
 * It had its own hand-written list naming only notificationsEnabled and
 * prayerSchedule, so changing the lead time or quiet hours saved the value and
 * never told the scheduler.
 */
describe('affectsReminders covers every reminder setting', () => {
  it.each(REMINDER_SETTING_KEYS)('is true for a change to %s', (key) => {
    expect(affectsReminders({ [key]: undefined as never })).toBe(false);
    expect(
      affectsReminders({
        [key]: key === 'prayerSchedule' ? [] : (1 as never),
      })
    ).toBe(true);
  });

  it('is false for a setting reminders do not depend on', () => {
    expect(affectsReminders({ dailyGoal: 8 })).toBe(false);
    expect(affectsReminders({ graceDaysEnabled: false })).toBe(false);
  });

  it('is what the store asks, rather than its own copy of the list', () => {
    const store = fs.readFileSync(path.join(ROOT, 'store', 'useAppStore.ts'), 'utf8');

    expect(store).toContain('affectsReminders(newSettings)');
  });
});
