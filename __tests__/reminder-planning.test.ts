/**
 * When a prayer reminder actually fires.
 *
 * "Prayer Reminders" used to be one boolean: the whole schedule or nothing,
 * always at the exact minute the prayer was due. These are the rules for the
 * three controls that replaced it — lead time, a per-prayer switch, and quiet
 * hours — and the edge they all share is midnight.
 */
import {
  REMINDER_LEAD_OPTIONS,
  reminderSummary,
  formatMinutesToTime,
  isWithinQuietHours,
  parseTimeToMinutes,
  planReminders,
  reminderBody,
} from '@/lib/reminders';
import { notificationScheduleFor } from '@/lib/settings';
import { PrayerScheduleItem } from '@/types';

function item(overrides: Partial<PrayerScheduleItem> = {}): PrayerScheduleItem {
  return {
    id: '1',
    name: 'Morning Prayer',
    time: '07:00',
    duration: 5,
    enabled: true,
    ...overrides,
  };
}

const base = {
  notificationsEnabled: true,
  reminderLeadMinutes: 0,
  quietHoursEnabled: false,
  quietHoursStart: '22:00',
  quietHoursEnd: '07:00',
  prayerSchedule: [item()],
};

describe('reading and writing times', () => {
  it('parses an ordinary time', () => {
    expect(parseTimeToMinutes('07:30')).toBe(450);
    expect(parseTimeToMinutes('00:00')).toBe(0);
    expect(parseTimeToMinutes('23:59')).toBe(1439);
  });

  it('refuses what is not a time, rather than guessing', () => {
    expect(parseTimeToMinutes('')).toBeNull();
    expect(parseTimeToMinutes('7pm')).toBeNull();
    expect(parseTimeToMinutes('24:00')).toBeNull();
    expect(parseTimeToMinutes('07:60')).toBeNull();
  });

  it('writes minutes back as a padded time, wrapping the day', () => {
    expect(formatMinutesToTime(450)).toBe('07:30');
    expect(formatMinutesToTime(0)).toBe('00:00');
    expect(formatMinutesToTime(-5)).toBe('23:55');
    expect(formatMinutesToTime(1440)).toBe('00:00');
  });
});

describe('quiet hours', () => {
  /** 22:00-07:00 is the obvious setting, and it wraps midnight. */
  const start = 22 * 60;
  const end = 7 * 60;

  it('silences a time inside a window that wraps midnight', () => {
    expect(isWithinQuietHours(22 * 60 + 30, start, end)).toBe(true);
    expect(isWithinQuietHours(3 * 60, start, end)).toBe(true);
    expect(isWithinQuietHours(6 * 60 + 59, start, end)).toBe(true);
  });

  it('leaves the waking day alone', () => {
    expect(isWithinQuietHours(7 * 60, start, end)).toBe(false);
    expect(isWithinQuietHours(12 * 60, start, end)).toBe(false);
    expect(isWithinQuietHours(21 * 60 + 59, start, end)).toBe(false);
  });

  it('handles a window inside one day', () => {
    expect(isWithinQuietHours(10 * 60, 9 * 60, 17 * 60)).toBe(true);
    expect(isWithinQuietHours(18 * 60, 9 * 60, 17 * 60)).toBe(false);
  });

  /**
   * Start equal to end is far more likely a half-finished edit than a request
   * for total silence, and reading it as all-day would silently switch every
   * reminder off.
   */
  it('silences nothing when the window has no length', () => {
    expect(isWithinQuietHours(12 * 60, 60, 60)).toBe(false);
  });

  it('includes the start minute and excludes the end minute', () => {
    expect(isWithinQuietHours(start, start, end)).toBe(true);
    expect(isWithinQuietHours(end, start, end)).toBe(false);
  });
});

describe('planning reminders', () => {
  it('registers nothing at all when reminders are off', () => {
    expect(planReminders({ ...base, notificationsEnabled: false })).toEqual([]);
  });

  it('returns the schedule untouched under the default settings', () => {
    const schedule = [item(), item({ id: '2', time: '12:00' })];

    expect(planReminders({ ...base, prayerSchedule: schedule })).toEqual(schedule);
  });

  it('skips a prayer time that is switched off', () => {
    expect(planReminders({ ...base, prayerSchedule: [item({ enabled: false })] })).toEqual([]);
  });

  /**
   * The whole point of a separate flag: `enabled` also drives app blocking, so
   * silencing a reminder must not stop the apps pausing.
   */
  it('silences a prayer whose own reminder is off, without disabling the prayer', () => {
    const silent = item({ reminderEnabled: false });

    expect(planReminders({ ...base, prayerSchedule: [silent] })).toEqual([]);
    expect(silent.enabled).toBe(true);
  });

  it('treats a prayer with no reminder flag as reminding, for rows written before the column existed', () => {
    const legacy = item();
    expect(legacy.reminderEnabled).toBeUndefined();
    expect(planReminders({ ...base, prayerSchedule: [legacy] })).toHaveLength(1);
  });

  it('moves the reminder earlier by the lead time', () => {
    const [planned] = planReminders({ ...base, reminderLeadMinutes: 10 });

    expect(planned.time).toBe('06:50');
    expect(planned.reminderLeadMinutes).toBe(10);
  });

  /** A prayer just after midnight has its reminder on the previous evening. */
  it('wraps the lead time back across midnight', () => {
    const [planned] = planReminders({
      ...base,
      reminderLeadMinutes: 15,
      prayerSchedule: [item({ time: '00:05' })],
    });

    expect(planned.time).toBe('23:50');
  });

  it('leaves the prayer time itself alone when shifting the reminder', () => {
    const schedule = [item()];
    planReminders({ ...base, reminderLeadMinutes: 30, prayerSchedule: schedule });

    expect(schedule[0].time).toBe('07:00');
  });

  it('drops a reminder that would land inside quiet hours', () => {
    const plan = planReminders({
      ...base,
      quietHoursEnabled: true,
      prayerSchedule: [item({ time: '22:30' }), item({ id: '2', time: '12:00' })],
    });

    expect(plan.map((entry) => entry.id)).toEqual(['2']);
  });

  /**
   * Quiet hours are about when the phone makes a noise, so the test is the
   * notification's time, not the prayer's.
   */
  it('judges quiet hours on when the reminder fires, not when the prayer is due', () => {
    const plan = planReminders({
      ...base,
      reminderLeadMinutes: 15,
      quietHoursEnabled: true,
      quietHoursStart: '22:00',
      quietHoursEnd: '07:00',
      // Due at 07:05, so the reminder lands at 06:50 — inside quiet hours.
      prayerSchedule: [item({ time: '07:05' })],
    });

    expect(plan).toEqual([]);
  });

  it('ignores quiet hours while they are switched off', () => {
    const plan = planReminders({ ...base, prayerSchedule: [item({ time: '23:00' })] });

    expect(plan).toHaveLength(1);
  });

  it('ignores a quiet window that is not a pair of times', () => {
    const plan = planReminders({
      ...base,
      quietHoursEnabled: true,
      quietHoursStart: 'nonsense',
      prayerSchedule: [item({ time: '23:00' })],
    });

    expect(plan).toHaveLength(1);
  });

  it('skips a schedule row whose time is unreadable rather than scheduling midnight', () => {
    expect(planReminders({ ...base, prayerSchedule: [item({ time: '' })] })).toEqual([]);
  });

  it('falls back to the old behaviour when the new settings are absent', () => {
    const schedule = [item()];

    expect(
      planReminders({ notificationsEnabled: true, prayerSchedule: schedule })
    ).toEqual(schedule);
  });
});

describe('how a reminder reads', () => {
  it('names the prayer when it fires on time', () => {
    expect(reminderBody('Morning Prayer', 0)).toBe('Morning Prayer');
    expect(reminderBody('Morning Prayer', undefined)).toBe('Morning Prayer');
  });

  /** A reminder ten minutes early must not claim the prayer is due now. */
  it('says how far ahead it is when it fires early', () => {
    expect(reminderBody('Morning Prayer', 10)).toBe('Morning Prayer in 10 minutes');
    expect(reminderBody('Morning Prayer', 60)).toBe('Morning Prayer in an hour');
  });

  it('still says something for a prayer with no name', () => {
    expect(reminderBody('   ', 0)).toBe('Prayer');
  });
});

describe('the seam the whole app goes through', () => {
  it('applies the same rules as the planner', () => {
    expect(notificationScheduleFor({ ...base, reminderLeadMinutes: 5 })[0].time).toBe('06:55');
  });

  it('offers only lead times the database constraint allows', () => {
    for (const lead of REMINDER_LEAD_OPTIONS) {
      expect(lead).toBeGreaterThanOrEqual(0);
      expect(lead).toBeLessThanOrEqual(60);
    }
  });
});

/**
 * Saying what the settings will actually do.
 *
 * Quiet hours and the per-prayer switch can between them silence every
 * reminder while each row still looks harmless on its own — a 22:00-07:00
 * window with a 15-minute lead silences a 07:00 prayer and neither row says
 * so. Sending nothing silently is indistinguishable from a broken feature.
 */
describe('the summary the Settings screen shows', () => {
  const three = [
    item({ id: '1', time: '07:00' }),
    item({ id: '2', time: '12:00' }),
    item({ id: '3', time: '22:30' }),
  ];

  it('says so plainly when reminders are off', () => {
    expect(reminderSummary({ ...base, notificationsEnabled: false })).toBe('Reminders are off.');
  });

  it('says there is nothing to remind about with no prayer times', () => {
    expect(reminderSummary({ ...base, prayerSchedule: [] })).toMatch(/No prayer times yet/);
  });

  it('confirms when every prayer time will remind', () => {
    expect(reminderSummary({ ...base, prayerSchedule: three })).toBe(
      'All 3 of your prayer times will remind you.'
    );
  });

  it('reads naturally for a single prayer time', () => {
    expect(reminderSummary(base)).toBe('Your prayer time will remind you.');
  });

  it('counts how many quiet hours took out', () => {
    expect(
      reminderSummary({ ...base, prayerSchedule: three, quietHoursEnabled: true })
    ).toBe(
      '2 of your 3 prayer times will remind you. The other 1 are silent or inside your quiet hours.'
    );
  });

  /** The failure that would otherwise look exactly like a broken feature. */
  it('warns when the settings silence everything', () => {
    const summary = reminderSummary({
      ...base,
      prayerSchedule: three,
      quietHoursEnabled: true,
      // 06:00 to 23:59 leaves none of the three prayer times able to remind.
      quietHoursStart: '06:00',
      quietHoursEnd: '23:59',
    });

    expect(summary).toMatch(/Nothing will remind you/);
    expect(summary).toMatch(/all 3 of your prayer times/);
  });

  it('warns when every prayer time was individually silenced', () => {
    const summary = reminderSummary({
      ...base,
      prayerSchedule: three.map((entry) => ({ ...entry, reminderEnabled: false })),
    });

    expect(summary).toMatch(/Nothing will remind you/);
  });

  /** A prayer that is switched off is not a reminder the user is missing. */
  it('counts only prayer times that are switched on', () => {
    const summary = reminderSummary({
      ...base,
      prayerSchedule: [...three, item({ id: '4', time: '15:00', enabled: false })],
    });

    expect(summary).toBe('All 3 of your prayer times will remind you.');
  });
});
