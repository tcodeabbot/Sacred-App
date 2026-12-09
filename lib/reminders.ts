/**
 * What a prayer reminder actually is, and when it fires.
 *
 * Before this, "Prayer Reminders" was a single boolean: notificationScheduleFor
 * returned either the whole schedule or nothing, and a reminder always fired at
 * the exact minute the prayer was set for. There was no way to be warned a few
 * minutes ahead, to silence one prayer time without silencing them all, or to
 * stop a late prayer time waking you.
 *
 * Three controls, all resolved here so the rules are testable rather than
 * spread through the notification service:
 *
 *  - lead time: fire this many minutes before the prayer is due
 *  - per-prayer: a prayer can block apps but stay silent
 *  - quiet hours: a window in which no reminder fires at all
 */
import { PrayerScheduleItem, UserSettings } from '@/types';

/**
 * Every setting planReminders reads.
 *
 * Reminders are registered with the OS, not re-derived on render, so a change
 * to any of these has to reach the scheduler. Both places that trigger a
 * resync — the store's updateSettings and the effect in app/_layout.tsx — work
 * from this one list, because each had its own hand-written copy and a setting
 * missing from either looks saved while the phone keeps the old notifications.
 */
export const REMINDER_SETTING_KEYS = [
  'notificationsEnabled',
  'reminderLeadMinutes',
  'quietHoursEnabled',
  'quietHoursStart',
  'quietHoursEnd',
  'prayerSchedule',
] as const satisfies readonly (keyof UserSettings)[];

/** Whether a settings change can alter which reminders exist. */
export function affectsReminders(patch: Partial<UserSettings>): boolean {
  return REMINDER_SETTING_KEYS.some((key) => patch[key] !== undefined);
}

/** The lead times offered. Minutes before the prayer is due. */
export const REMINDER_LEAD_OPTIONS = [0, 5, 10, 15, 30] as const;

export type ReminderLead = (typeof REMINDER_LEAD_OPTIONS)[number];

const MINUTES_IN_DAY = 24 * 60;

/**
 * A reminder to register.
 *
 * It is a schedule item whose `time` has already been moved to when the
 * notification should fire, so the notification service keeps reading `time`
 * and needs to know nothing about lead times. `reminderLeadMinutes` is present
 * only when the time was actually shifted, which is what lets the notification
 * say "in 10 minutes" instead of "now".
 */
export type ReminderPlanItem = PrayerScheduleItem & { reminderLeadMinutes?: number };

/** "HH:mm" to minutes since midnight, or null if it is not a time. */
export function parseTimeToMinutes(time: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!match) return null;

  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;

  return hours * 60 + minutes;
}

/** Minutes since midnight back to "HH:mm", wrapping across the day boundary. */
export function formatMinutesToTime(minutes: number): string {
  const wrapped = ((minutes % MINUTES_IN_DAY) + MINUTES_IN_DAY) % MINUTES_IN_DAY;
  const hours = Math.floor(wrapped / 60);

  return `${String(hours).padStart(2, '0')}:${String(wrapped % 60).padStart(2, '0')}`;
}

/**
 * Whether a time falls inside the quiet window.
 *
 * The window routinely wraps midnight — 22:00 to 07:00 is the obvious setting —
 * so this cannot be a simple `start <= t && t < end`. A zero-length window
 * silences nothing, rather than silencing the whole day, because start and end
 * landing on the same value is far more likely to be a half-finished edit than
 * a request for total silence.
 */
export function isWithinQuietHours(
  timeMinutes: number,
  startMinutes: number,
  endMinutes: number
): boolean {
  if (startMinutes === endMinutes) return false;

  return startMinutes < endMinutes
    ? timeMinutes >= startMinutes && timeMinutes < endMinutes
    : timeMinutes >= startMinutes || timeMinutes < endMinutes;
}

type ReminderSettings = Pick<UserSettings, 'notificationsEnabled' | 'prayerSchedule'> &
  Partial<
    Pick<
      UserSettings,
      'reminderLeadMinutes' | 'quietHoursEnabled' | 'quietHoursStart' | 'quietHoursEnd'
    >
  >;

/**
 * The reminders these settings call for, in the order they were scheduled.
 *
 * Returns the schedule items untouched when nothing shifts or suppresses them,
 * so the default configuration registers exactly what it always did.
 */
export function planReminders(settings: ReminderSettings): ReminderPlanItem[] {
  if (!settings.notificationsEnabled) return [];

  const lead = Math.max(0, settings.reminderLeadMinutes ?? 0);

  const quietStart = settings.quietHoursEnabled
    ? parseTimeToMinutes(settings.quietHoursStart ?? '')
    : null;
  const quietEnd = settings.quietHoursEnabled
    ? parseTimeToMinutes(settings.quietHoursEnd ?? '')
    : null;

  const plan: ReminderPlanItem[] = [];

  for (const item of settings.prayerSchedule) {
    // `enabled` is the prayer itself — it also drives app blocking. A silent
    // prayer time is `reminderEnabled: false`, which leaves the block in place
    // and only stops the notification. Undefined means on, so a schedule row
    // written before this existed still reminds.
    if (!item.enabled) continue;
    if (item.reminderEnabled === false) continue;

    const dueMinutes = parseTimeToMinutes(item.time);
    if (dueMinutes === null) continue;

    const fireMinutes = ((dueMinutes - lead) % MINUTES_IN_DAY + MINUTES_IN_DAY) % MINUTES_IN_DAY;

    // Judged on when the notification would arrive, not when the prayer is due:
    // quiet hours exist to stop the phone making a noise.
    if (
      quietStart !== null &&
      quietEnd !== null &&
      isWithinQuietHours(fireMinutes, quietStart, quietEnd)
    ) {
      continue;
    }

    plan.push(
      lead > 0
        ? { ...item, time: formatMinutesToTime(fireMinutes), reminderLeadMinutes: lead }
        : item
    );
  }

  return plan;
}

/**
 * What the current settings will actually do, in one line.
 *
 * Quiet hours and the per-prayer switch can between them silence every
 * reminder, and the rows that caused it each look harmless on their own: a
 * window of 22:00-07:00 with a lead time of 15 minutes silences a 07:00 prayer
 * without either row saying so. Silently sending nothing is indistinguishable
 * from the feature being broken, so the screen says what will happen.
 */
export function reminderSummary(settings: ReminderSettings): string {
  if (!settings.notificationsEnabled) return 'Reminders are off.';

  const live = settings.prayerSchedule.filter((item) => item.enabled).length;
  if (live === 0) return 'No prayer times yet, so there is nothing to remind you about.';

  const planned = planReminders(settings).length;

  if (planned === 0) {
    return `Nothing will remind you: all ${live} of your prayer times are silent or inside your quiet hours.`;
  }

  if (planned < live) {
    return `${planned} of your ${live} prayer times will remind you. The other ${live - planned} are silent or inside your quiet hours.`;
  }

  return live === 1
    ? 'Your prayer time will remind you.'
    : `All ${live} of your prayer times will remind you.`;
}

/** How a reminder should read, given how far ahead of the prayer it arrives. */
export function reminderBody(name: string, leadMinutes: number | undefined): string {
  const prayer = name?.trim() || 'Prayer';

  if (!leadMinutes || leadMinutes <= 0) return prayer;
  if (leadMinutes === 60) return `${prayer} in an hour`;

  return `${prayer} in ${leadMinutes} minutes`;
}
