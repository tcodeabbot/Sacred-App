-- ============================================================================
-- REMINDER CUSTOMISATION
--
-- "Prayer Reminders" was a single boolean. notificationScheduleFor returned
-- either the whole schedule or nothing, and a reminder always fired at the
-- exact minute the prayer was due. There was no way to be warned a few minutes
-- ahead, to silence one prayer time without silencing them all, or to stop a
-- late prayer time waking the user.
--
-- Three controls, so all three need somewhere to live.
--
-- Additive only: every column is nullable or defaulted, no existing row is
-- rewritten, and the defaults reproduce exactly what the app did before. A
-- client built before this migration keeps working against a database that has
-- it, and a client built after it keeps working against one that does not —
-- lib/database.ts defaults each column when it reads null.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Account-wide reminder preferences
-- ----------------------------------------------------------------------------

ALTER TABLE public.user_settings
  -- Minutes before the prayer that its reminder arrives. 0 is the old
  -- behaviour: fire at the minute the prayer is due.
  ADD COLUMN IF NOT EXISTS reminder_lead_minutes INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS quiet_hours_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  -- "HH:mm". The window is allowed to wrap midnight, and 22:00-07:00 is the
  -- expected shape of it, so these are two independent times rather than a
  -- range type.
  ADD COLUMN IF NOT EXISTS quiet_hours_start TEXT NOT NULL DEFAULT '22:00',
  ADD COLUMN IF NOT EXISTS quiet_hours_end TEXT NOT NULL DEFAULT '07:00';

-- Guards against a lead time the UI does not offer and the planner would treat
-- as nonsense. An hour is already further ahead than a reminder is useful.
ALTER TABLE public.user_settings
  DROP CONSTRAINT IF EXISTS user_settings_reminder_lead_minutes_range;

ALTER TABLE public.user_settings
  ADD CONSTRAINT user_settings_reminder_lead_minutes_range
  CHECK (reminder_lead_minutes >= 0 AND reminder_lead_minutes <= 60);

-- ----------------------------------------------------------------------------
-- Per-prayer reminder switch
-- ----------------------------------------------------------------------------

-- Deliberately NOT reusing prayer_schedule.enabled: that column also drives app
-- blocking, so turning it off to silence the 7am reminder would stop the 7am
-- block as well. A prayer with enabled = true and reminder_enabled = false
-- still pauses apps, and says nothing.
--
-- Defaults TRUE so every prayer time that exists today keeps reminding.
ALTER TABLE public.prayer_schedule
  ADD COLUMN IF NOT EXISTS reminder_enabled BOOLEAN NOT NULL DEFAULT TRUE;
