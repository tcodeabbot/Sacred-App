# Database Migrations

This directory contains SQL migration files for the Sacred app Supabase database.

## Running Migrations

### Option 1: Using Supabase Dashboard (Recommended)

1. Go to your Supabase project dashboard: https://supabase.com/dashboard
2. Navigate to your project (`fnlaskwfkgdpyjxeipnp`)
3. Go to **SQL Editor** in the left sidebar
4. Click **New Query**
5. Copy and paste the contents of the migration file you want to run
6. Click **Run** to execute the migration

### Option 2: Using Supabase CLI

If you have the Supabase CLI installed:

```bash
# From the project root directory
supabase db push
```

## Migration Files

### `001_initial_schema.sql`
- Creates the initial database schema for the app
- Includes tables for profiles, settings, stats, prayer sessions, etc.
- **Status**: Should already be applied

### `002_add_prayer_schedule.sql`
- Adds `prayer_schedule` table for user's custom prayer times
- Includes fields for name, time, duration, enabled status
- Adds support for linking scheduled prayers to user's custom prayers
- Creates default prayer schedule on user signup
- **Status**: Applied

### `003_add_prayers_and_collections.sql`
- Adds `prayers` and `prayer_collections` tables, so a user can write and
  organise their own prayers
- Adds `prayer_schedule.selected_prayer_id`, letting a scheduled prayer open on
  one of them
- **Status**: Applied

### `004_add_onboarding_completed.sql`
- Adds the flag the router reads to decide whether onboarding has been done
- **Status**: Applied

### `005_remove_seeded_prayers.sql`
- Stops seeding starter prayers and collections on signup
- **Status**: Applied

### `006_journal_and_scripture_favorites.sql`
- Adds a partial index on `prayer_sessions (user_id, started_at DESC)` for rows
  carrying `journal_entry`, which is what the Reflections screen queries. Without
  it, listing the journal scans every prayer the account has recorded.
- Adds the `scripture_favorites` table, with RLS, for verses the user keeps.
  `scripture_reflections` cannot hold these: its `reflection` column is NOT NULL,
  and "keep this verse" is not a reflection.
- Additive only — it creates an index and a table, and changes no existing row.
- **Status**: APPLIED 2026-12-09 (at the owner's instruction). This entry used to
  say "Applied" before it was: `scripture_favorites` did not exist until now, so
  saving a verse could not have worked. Verified afterwards: the table exists
  with RLS on.

### `007_reminder_customisation.sql`
- Adds `user_settings.reminder_lead_minutes`, `quiet_hours_enabled`,
  `quiet_hours_start` and `quiet_hours_end`, so a reminder can arrive ahead of
  the prayer and a quiet window can suppress it
- Adds `prayer_schedule.reminder_enabled`, so one prayer time can stay silent
  while still pausing apps. Deliberately not `enabled`, which also drives
  blocking.
- Additive only, and every default reproduces the previous behaviour. The client
  defaults each column when it reads null, so an un-migrated database still
  works.
- **Status**: APPLIED 2026-12-08 (at the owner's instruction, after "Not Saved"
  errors on the new reminder rows: the columns did not exist, so Postgres
  rejected the whole write). All 7 existing prayer_schedule rows took
  reminder_enabled = true and the single user_settings row took the defaults;
  nothing was rewritten.

## Current Migration Status

To check which migrations have been applied, run this query in the SQL Editor:

```sql
SELECT * FROM _prisma_migrations ORDER BY finished_at DESC;
```

## Applying Migration 002

To apply the prayer schedule migration:

1. Open Supabase Dashboard → SQL Editor
2. Copy the entire contents of `002_add_prayer_schedule.sql`
3. Paste into a new query
4. Run the query
5. Verify the table was created:

```sql
SELECT * FROM prayer_schedule LIMIT 10;
```

## Verifying the Migration

After running the migration, verify it worked:

```sql
-- Check if the table exists and has the correct columns
SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_name = 'prayer_schedule'
ORDER BY ordinal_position;
```

Expected columns:
- `id` (uuid)
- `user_id` (uuid)
- `name` (text)
- `time` (text)
- `duration` (integer)
- `enabled` (boolean)
- `selected_prayer_id` (uuid, nullable)
- `sort_order` (integer)
- `created_at` (timestamp with time zone)
- `updated_at` (timestamp with time zone)

## Troubleshooting

### Error: "relation already exists"
The migration has already been run. You can skip it or drop the table first:
```sql
DROP TABLE IF EXISTS prayer_schedule CASCADE;
```
Then run the migration again.

### Error: "permission denied"
Make sure you're logged in to the correct Supabase project and have admin permissions.

### Error: "function does not exist"
Make sure `001_initial_schema.sql` has been run first, as it creates necessary functions.
