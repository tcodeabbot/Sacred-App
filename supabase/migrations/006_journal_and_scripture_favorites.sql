-- ============================================================================
-- JOURNAL REVIEW AND SAVED VERSES
--
-- Two gaps this closes:
--
--   1. prayer_sessions.journal_entry has existed since 001 and nothing could
--      ever read it back in a useful order. The Journal screen asks for "the
--      sessions I wrote something in, newest first", which without a partial
--      index is a full scan of every prayer the account has ever recorded.
--
--   2. Saving a verse had nowhere to go. scripture_reflections requires a
--      reflection (NOT NULL), so it cannot represent "keep this verse" without
--      inventing text the user never wrote. Favourites get their own table.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Journal entries: the index behind the Journal list
-- ----------------------------------------------------------------------------

-- Partial, because only a minority of sessions carry writing, and the Journal
-- list never asks about the others.
CREATE INDEX IF NOT EXISTS idx_prayer_sessions_journal
  ON public.prayer_sessions (user_id, started_at DESC)
  WHERE journal_entry IS NOT NULL;

-- ----------------------------------------------------------------------------
-- SCRIPTURE FAVORITES
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.scripture_favorites (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  -- The id from constants/scriptures.ts, e.g. 'ps-46-10'. Text rather than a
  -- foreign key because the library ships with the app rather than living in
  -- the database.
  scripture_id TEXT NOT NULL,
  -- The verse and reference are copied in so a saved verse still reads
  -- correctly if the library is later re-worded or re-translated.
  text TEXT NOT NULL,
  reference TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  -- Saving the same verse twice is the same fact, not two of them.
  UNIQUE (user_id, scripture_id)
);

CREATE INDEX IF NOT EXISTS idx_scripture_favorites_user_id
  ON public.scripture_favorites (user_id, created_at DESC);

ALTER TABLE public.scripture_favorites ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own saved verses"
  ON public.scripture_favorites FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can save own verses"
  ON public.scripture_favorites FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can unsave own verses"
  ON public.scripture_favorites FOR DELETE
  USING (auth.uid() = user_id);
