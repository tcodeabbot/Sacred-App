import { supabase } from '@/config/supabase';
import {
  User,
  UserSettings,
  UserStats,
  PrayerSession,
  BlockedApp,
  ScriptureReflection,
  PrayerScheduleItem,
  PrayerCollection,
  UserPrayer,
  JournalEntry,
  ScriptureFavorite,
} from '@/types';
import { secondsToStoredMinutes, storedMinutesToSeconds } from '@/lib/prayerSession';

// ============================================================================
// PROFILE OPERATIONS
// ============================================================================

export async function getProfile(userId: string) {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .single();

  if (error) throw error;
  return data as User;
}

export async function updateProfile(userId: string, updates: Partial<User>) {
  const { data, error } = await supabase
    .from('profiles')
    .update({
      name: updates.name,
      is_premium: updates.isPremium,
    })
    .eq('id', userId)
    .select()
    .single();

  if (error) throw error;
  return data;
}

/**
 * Whether this account has finished onboarding.
 *
 * Server-side rather than local so it survives a reinstall and follows the
 * account across devices - the in-memory store cannot tell a new user from a
 * returning one, since it resets to false on every launch.
 */
export async function getOnboardingCompleted(userId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('profiles')
    .select('onboarding_completed')
    .eq('id', userId)
    .maybeSingle();

  if (error) throw error;

  // No profile row yet means the handle_new_user trigger has not caught up on
  // a just-created account. That is a user who still needs onboarding, not one
  // who is done, so fall back to false rather than skipping the flow.
  return data?.onboarding_completed ?? false;
}

/**
 * An upsert, not an update. An update that matches no row succeeds without
 * writing anything, so an account with no profiles row (the handle_new_user
 * trigger lagged, or the row was deleted) could finish onboarding and still be
 * sent through it on every sign-in. getOnboardingCompleted reads such an
 * account as "not done", so the write has to create the row.
 */
export async function setOnboardingCompleted(userId: string): Promise<void> {
  const { error } = await supabase
    .from('profiles')
    .upsert({ id: userId, onboarding_completed: true }, { onConflict: 'id' });

  if (error) throw error;
}

// ============================================================================
// USER SETTINGS OPERATIONS
// ============================================================================

export async function getUserSettings(userId: string) {
  const { data, error } = await supabase
    .from('user_settings')
    .select('*')
    .eq('user_id', userId)
    .single();

  if (error) throw error;

  // Map snake_case to camelCase
  return {
    pauseDuration: data.pause_duration,
    dailyGoal: data.daily_goal,
    frequency: data.frequency,
    prayerStyle: data.prayer_style,
    notificationsEnabled: data.notifications_enabled,
    // Defaulted here rather than trusted: migration 007 adds these columns, and
    // a client running against a database that has not had it applied yet must
    // fall back to the behaviour the app always had, not to undefined.
    reminderLeadMinutes: data.reminder_lead_minutes ?? 0,
    quietHoursEnabled: data.quiet_hours_enabled ?? false,
    quietHoursStart: data.quiet_hours_start ?? '22:00',
    quietHoursEnd: data.quiet_hours_end ?? '07:00',
    graceDaysEnabled: data.grace_days_enabled,
    maxGraceDays: data.max_grace_days,
    maxConsecutiveGraceDays: data.max_consecutive_grace_days,
  } as UserSettings;
}

/** camelCase setting -> its user_settings column. */
const SETTINGS_COLUMNS: Partial<Record<keyof UserSettings, string>> = {
  pauseDuration: 'pause_duration',
  dailyGoal: 'daily_goal',
  frequency: 'frequency',
  prayerStyle: 'prayer_style',
  notificationsEnabled: 'notifications_enabled',
  reminderLeadMinutes: 'reminder_lead_minutes',
  quietHoursEnabled: 'quiet_hours_enabled',
  quietHoursStart: 'quiet_hours_start',
  quietHoursEnd: 'quiet_hours_end',
  graceDaysEnabled: 'grace_days_enabled',
  maxGraceDays: 'max_grace_days',
  maxConsecutiveGraceDays: 'max_consecutive_grace_days',
};

/**
 * Stores the settings that were actually changed.
 *
 * An upsert rather than an update because handle_new_user creates the
 * user_settings row from a trigger, which can lag a just-created account - the
 * same gap getOnboardingCompleted allows for. An update would match no rows
 * there and fail, which the Settings screen can only report as "could not
 * save". user_id is unique, so conflicting on it either edits the existing row
 * or creates one with the column defaults.
 *
 * Only the keys present in `settings` are sent: spelling the absent ones out
 * as undefined would, on the insert half of the upsert, write over whatever the
 * account had with a default it never chose.
 */
export async function updateUserSettings(
  userId: string,
  settings: Partial<UserSettings>
) {
  const row: Record<string, unknown> = { user_id: userId };

  for (const [key, column] of Object.entries(SETTINGS_COLUMNS)) {
    const value = settings[key as keyof UserSettings];
    if (value !== undefined) {
      row[column] = value;
    }
  }

  const { data, error } = await supabase
    .from('user_settings')
    .upsert(row, { onConflict: 'user_id' })
    .select()
    .single();

  if (error) throw error;
  return data;
}

// ============================================================================
// USER STATS OPERATIONS
// ============================================================================

export async function getUserStats(userId: string) {
  const { data, error } = await supabase
    .from('user_stats')
    .select('*')
    .eq('user_id', userId)
    .single();

  if (error) throw error;

  return {
    currentStreak: data.current_streak,
    longestStreak: data.longest_streak,
    bestStreak: data.best_streak,
    totalPrayers: data.total_prayers,
    totalMinutes: data.total_minutes,
    weeklyPrayers: data.weekly_prayers,
    graceDaysUsed: data.grace_days_used.map((d: string) => new Date(d)),
    consecutiveGraceDays: data.consecutive_grace_days,
  } as UserStats;
}

/**
 * Records a finished prayer against the account's running totals.
 *
 * `durationSeconds` is seconds, like every other duration in the app; the RPC's
 * p_duration is minutes, because it adds straight onto user_stats.total_minutes.
 * Returns the stats the server recalculated, so a caller can show a streak that
 * already counts the prayer just finished instead of yesterday's number.
 */
export async function updateUserStatsAfterPrayer(
  userId: string,
  durationSeconds: number,
  completedAt: Date = new Date()
) {
  const { error } = await supabase.rpc('update_stats_after_prayer', {
    p_user_id: userId,
    p_duration: secondsToStoredMinutes(durationSeconds),
    p_completed_at: completedAt.toISOString(),
  });

  if (error) throw error;

  // Fetch and return updated stats
  return getUserStats(userId);
}

// ============================================================================
// PRAYER SESSION OPERATIONS
// ============================================================================

/**
 * Writes a finished prayer. `session.duration` is seconds, as everywhere else
 * in the app; the prayer_sessions.duration column is whole minutes.
 */
export async function createPrayerSession(
  userId: string,
  session: Omit<PrayerSession, 'id' | 'createdAt'>
) {
  const { data, error } = await supabase
    .from('prayer_sessions')
    .insert({
      user_id: userId,
      started_at: session.startedAt.toISOString(),
      completed_at: session.completedAt?.toISOString(),
      duration: secondsToStoredMinutes(session.duration),
      triggered_by: session.triggeredBy,
      completed: session.completed,
      mode: session.mode,
      journal_entry: session.journalEntry,
      intent: session.intent,
      tags: session.tags,
    })
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function updatePrayerSession(
  sessionId: string,
  updates: Partial<PrayerSession>
) {
  const { data, error } = await supabase
    .from('prayer_sessions')
    .update({
      completed_at: updates.completedAt?.toISOString(),
      // Left undefined when the caller is not changing it, so the column keeps
      // its value rather than being overwritten with a converted zero.
      duration:
        updates.duration === undefined ? undefined : secondsToStoredMinutes(updates.duration),
      completed: updates.completed,
      journal_entry: updates.journalEntry,
      intent: updates.intent,
      tags: updates.tags,
    })
    .eq('id', sessionId)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function getPrayerSessions(
  userId: string,
  limit: number = 50,
  offset: number = 0
) {
  const { data, error } = await supabase
    .from('prayer_sessions')
    .select('*')
    .eq('user_id', userId)
    .order('started_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (error) throw error;

  return data.map((session) => ({
    id: session.id,
    startedAt: new Date(session.started_at),
    completedAt: session.completed_at ? new Date(session.completed_at) : null,
    duration: storedMinutesToSeconds(session.duration),
    triggeredBy: session.triggered_by,
    completed: session.completed,
    mode: session.mode,
    journalEntry: session.journal_entry,
    intent: session.intent,
    tags: session.tags,
  })) as PrayerSession[];
}

/**
 * The most Journey will read in one go.
 *
 * Twelve weeks at a handful of prayers a day is a few hundred rows, so this is
 * headroom rather than a limit anyone should hit; it is here so a very old
 * account cannot pull its whole history into memory.
 */
export const HISTORY_ROW_LIMIT = 1000;

/**
 * This account's prayer sessions from `since` onwards, oldest first.
 *
 * The Journey screen needs real per-day history for its heat map and its
 * time-of-day breakdown, which the seven numbers in `user_stats.weekly_prayers`
 * cannot give. Only the columns history needs are selected - journal entries
 * and intents can be long, and nothing here reads them.
 *
 * The rows come back newest-first under the cap, so an account past the limit
 * loses its oldest history rather than its most recent, and are reversed into
 * chronological order because the badge rules read prayers in sequence.
 */
export async function getPrayerSessionsSince(
  userId: string,
  since: Date,
  limit: number = HISTORY_ROW_LIMIT
) {
  const { data, error } = await supabase
    .from('prayer_sessions')
    .select('id, started_at, completed_at, duration, triggered_by, completed')
    .eq('user_id', userId)
    .gte('started_at', since.toISOString())
    .order('started_at', { ascending: false })
    .limit(limit);

  if (error) throw error;

  return (data ?? [])
    .map((session) => ({
      id: session.id,
      startedAt: new Date(session.started_at),
      completedAt: session.completed_at ? new Date(session.completed_at) : null,
      duration: session.duration,
      triggeredBy: session.triggered_by,
      completed: session.completed,
    }))
    .reverse() as PrayerSession[];
}

export async function getTodaysPrayerSessions(userId: string) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const { data, error } = await supabase
    .from('prayer_sessions')
    .select('*')
    .eq('user_id', userId)
    .gte('started_at', today.toISOString())
    .order('started_at', { ascending: false });

  if (error) throw error;

  return data.map((session) => ({
    id: session.id,
    startedAt: new Date(session.started_at),
    completedAt: session.completed_at ? new Date(session.completed_at) : null,
    duration: storedMinutesToSeconds(session.duration),
    triggeredBy: session.triggered_by,
    completed: session.completed,
    mode: session.mode,
    journalEntry: session.journal_entry,
    intent: session.intent,
    tags: session.tags,
  })) as PrayerSession[];
}

// ============================================================================
// BLOCKED APPS OPERATIONS
// ============================================================================

export async function getBlockedApps(userId: string) {
  const { data, error } = await supabase
    .from('blocked_apps')
    .select('*')
    .eq('user_id', userId);

  if (error) throw error;

  return data.map((app) => ({
    id: app.app_id,
    name: app.name,
    icon: app.icon,
    gradient: app.gradient as readonly string[],
    isBlocked: app.is_blocked,
  })) as BlockedApp[];
}

export async function updateBlockedApp(
  userId: string,
  appId: string,
  isBlocked: boolean
) {
  const { data, error } = await supabase
    .from('blocked_apps')
    .update({ is_blocked: isBlocked })
    .eq('user_id', userId)
    .eq('app_id', appId)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function addBlockedApp(userId: string, app: BlockedApp) {
  const { data, error } = await supabase
    .from('blocked_apps')
    .insert({
      user_id: userId,
      app_id: app.id,
      name: app.name,
      icon: app.icon,
      gradient: app.gradient,
      is_blocked: app.isBlocked,
    })
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function removeBlockedApp(userId: string, appId: string) {
  const { error } = await supabase
    .from('blocked_apps')
    .delete()
    .eq('user_id', userId)
    .eq('app_id', appId);

  if (error) throw error;
}

// ============================================================================
// SCRIPTURE REFLECTIONS OPERATIONS
// ============================================================================

export async function getScriptureReflections(
  userId: string,
  limit: number = 50,
  offset: number = 0
) {
  const { data, error } = await supabase
    .from('scripture_reflections')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (error) throw error;

  return data.map((reflection) => ({
    id: reflection.id,
    scriptureId: reflection.scripture_id,
    text: reflection.text,
    reference: reflection.reference,
    reflection: reflection.reflection,
    createdAt: new Date(reflection.created_at),
    isFavorite: reflection.is_favorite,
  })) as ScriptureReflection[];
}

export async function createScriptureReflection(
  userId: string,
  reflection: Omit<ScriptureReflection, 'id' | 'createdAt'>
) {
  const { data, error } = await supabase
    .from('scripture_reflections')
    .insert({
      user_id: userId,
      scripture_id: reflection.scriptureId,
      text: reflection.text,
      reference: reflection.reference,
      reflection: reflection.reflection,
      is_favorite: reflection.isFavorite,
    })
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function updateScriptureReflection(
  reflectionId: string,
  updates: Partial<ScriptureReflection>
) {
  const { data, error } = await supabase
    .from('scripture_reflections')
    .update({
      reflection: updates.reflection,
      is_favorite: updates.isFavorite,
    })
    .eq('id', reflectionId)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function deleteScriptureReflection(reflectionId: string) {
  const { error } = await supabase
    .from('scripture_reflections')
    .delete()
    .eq('id', reflectionId);

  if (error) throw error;
}

export async function getFavoriteReflections(userId: string) {
  const { data, error } = await supabase
    .from('scripture_reflections')
    .select('*')
    .eq('user_id', userId)
    .eq('is_favorite', true)
    .order('created_at', { ascending: false });

  if (error) throw error;

  return data.map((reflection) => ({
    id: reflection.id,
    scriptureId: reflection.scripture_id,
    text: reflection.text,
    reference: reflection.reference,
    reflection: reflection.reflection,
    createdAt: new Date(reflection.created_at),
    isFavorite: reflection.is_favorite,
  })) as ScriptureReflection[];
}

// ============================================================================
// PRAYER SCHEDULE OPERATIONS
// ============================================================================

export async function getPrayerSchedule(userId: string) {
  const { data, error } = await supabase
    .from('prayer_schedule')
    .select('*')
    .eq('user_id', userId)
    .order('sort_order', { ascending: true });

  if (error) throw error;

  return data.map((item) => ({
    id: item.id,
    name: item.name,
    time: item.time,
    duration: item.duration,
    enabled: item.enabled,
    // Null until migration 007 is applied; treated as on, which is what every
    // existing prayer time did before a per-prayer switch existed.
    reminderEnabled: item.reminder_enabled ?? true,
    selectedPrayerId: item.selected_prayer_id || undefined,
  })) as PrayerScheduleItem[];
}

export async function createPrayerScheduleItem(
  userId: string,
  item: Omit<PrayerScheduleItem, 'id'>
) {
  // Get the next sort_order
  const { data: existingItems } = await supabase
    .from('prayer_schedule')
    .select('sort_order')
    .eq('user_id', userId)
    .order('sort_order', { ascending: false })
    .limit(1);

  const nextSortOrder = existingItems && existingItems.length > 0
    ? existingItems[0].sort_order + 1
    : 1;

  const { data, error } = await supabase
    .from('prayer_schedule')
    .insert({
      user_id: userId,
      name: item.name,
      time: item.time,
      duration: item.duration,
      enabled: item.enabled,
      // Omitting this would let the column default to true and quietly undo a
      // prayer time the user added with its reminder already switched off.
      reminder_enabled: item.reminderEnabled !== false,
      sort_order: nextSortOrder,
    })
    .select()
    .single();

  if (error) throw error;

  return {
    id: data.id,
    name: data.name,
    time: data.time,
    duration: data.duration,
    enabled: data.enabled,
    reminderEnabled: data.reminder_enabled ?? true,
    selectedPrayerId: data.selected_prayer_id || undefined,
  } as PrayerScheduleItem;
}

export async function updatePrayerScheduleItem(
  itemId: string,
  updates: Partial<Omit<PrayerScheduleItem, 'id'>>
) {
  // Only include fields that are actually provided
  const updateData: Record<string, unknown> = {};
  if (updates.name !== undefined) updateData.name = updates.name;
  if (updates.time !== undefined) updateData.time = updates.time;
  if (updates.duration !== undefined) updateData.duration = updates.duration;
  if (updates.enabled !== undefined) updateData.enabled = updates.enabled;
  if (updates.reminderEnabled !== undefined) updateData.reminder_enabled = updates.reminderEnabled;
  if (updates.selectedPrayerId !== undefined) updateData.selected_prayer_id = updates.selectedPrayerId || null;

  const { data, error } = await supabase
    .from('prayer_schedule')
    .update(updateData)
    .eq('id', itemId)
    .select()
    .single();

  if (error) throw error;

  return {
    id: data.id,
    name: data.name,
    time: data.time,
    duration: data.duration,
    enabled: data.enabled,
    selectedPrayerId: data.selected_prayer_id || undefined,
  } as PrayerScheduleItem;
}

export async function deletePrayerScheduleItem(itemId: string) {
  const { error } = await supabase
    .from('prayer_schedule')
    .delete()
    .eq('id', itemId);

  if (error) throw error;
}

export async function updatePrayerSchedule(
  userId: string,
  schedule: PrayerScheduleItem[]
) {
  // Delete all existing schedule items
  await supabase
    .from('prayer_schedule')
    .delete()
    .eq('user_id', userId);

  // Insert new schedule items
  const { data, error } = await supabase
    .from('prayer_schedule')
    .insert(
      schedule.map((item, index) => ({
        id: item.id === 'new' ? undefined : item.id,
        user_id: userId,
        name: item.name,
        time: item.time,
        duration: item.duration,
        enabled: item.enabled,
        selected_prayer_id: item.selectedPrayerId || null,
        sort_order: index + 1,
      }))
    )
    .select();

  if (error) throw error;

  return data.map((item) => ({
    id: item.id,
    name: item.name,
    time: item.time,
    duration: item.duration,
    enabled: item.enabled,
    selectedPrayerId: item.selected_prayer_id || undefined,
  })) as PrayerScheduleItem[];
}

// ============================================================================
// PRAYER COLLECTIONS OPERATIONS
// ============================================================================

export async function getPrayerCollections(userId: string) {
  const { data, error } = await supabase
    .from('prayer_collections')
    .select('*')
    .eq('user_id', userId)
    .order('sort_order', { ascending: true });

  if (error) throw error;

  return data.map((collection) => ({
    id: collection.id,
    name: collection.name,
    description: collection.description,
    color: collection.color as PrayerCollection['color'],
    sortOrder: collection.sort_order,
  })) as PrayerCollection[];
}

export async function createPrayerCollection(
  userId: string,
  collection: Omit<PrayerCollection, 'id' | 'sortOrder'>
) {
  // Get the next sort_order
  const { data: existingItems } = await supabase
    .from('prayer_collections')
    .select('sort_order')
    .eq('user_id', userId)
    .order('sort_order', { ascending: false })
    .limit(1);

  const nextSortOrder = existingItems && existingItems.length > 0
    ? existingItems[0].sort_order + 1
    : 1;

  const { data, error } = await supabase
    .from('prayer_collections')
    .insert({
      user_id: userId,
      name: collection.name,
      description: collection.description,
      color: collection.color,
      sort_order: nextSortOrder,
    })
    .select()
    .single();

  if (error) throw error;

  return {
    id: data.id,
    name: data.name,
    description: data.description,
    color: data.color as PrayerCollection['color'],
    sortOrder: data.sort_order,
  } as PrayerCollection;
}

export async function updatePrayerCollection(
  collectionId: string,
  updates: Partial<Omit<PrayerCollection, 'id'>>
) {
  const updateData: Record<string, unknown> = {};
  if (updates.name !== undefined) updateData.name = updates.name;
  if (updates.description !== undefined) updateData.description = updates.description;
  if (updates.color !== undefined) updateData.color = updates.color;
  if (updates.sortOrder !== undefined) updateData.sort_order = updates.sortOrder;

  const { data, error } = await supabase
    .from('prayer_collections')
    .update(updateData)
    .eq('id', collectionId)
    .select()
    .single();

  if (error) throw error;

  return {
    id: data.id,
    name: data.name,
    description: data.description,
    color: data.color as PrayerCollection['color'],
    sortOrder: data.sort_order,
  } as PrayerCollection;
}

export async function deletePrayerCollection(collectionId: string) {
  const { error } = await supabase
    .from('prayer_collections')
    .delete()
    .eq('id', collectionId);

  if (error) throw error;
}

// ============================================================================
// USER PRAYERS OPERATIONS
// ============================================================================

export async function getUserPrayers(userId: string) {
  const { data, error } = await supabase
    .from('prayers')
    .select('*')
    .eq('user_id', userId)
    .order('sort_order', { ascending: true });

  if (error) throw error;

  return data.map((prayer) => ({
    id: prayer.id,
    collectionId: prayer.collection_id || undefined,
    title: prayer.title,
    excerpt: prayer.excerpt,
    fullText: prayer.full_text || undefined,
    isFavorite: prayer.is_favorite,
    sortOrder: prayer.sort_order,
    createdAt: new Date(prayer.created_at),
  })) as UserPrayer[];
}

export async function getUserPrayersByCollection(
  userId: string,
  collectionId: string | null
) {
  let query = supabase
    .from('prayers')
    .select('*')
    .eq('user_id', userId)
    .order('sort_order', { ascending: true });

  if (collectionId === null) {
    query = query.is('collection_id', null);
  } else {
    query = query.eq('collection_id', collectionId);
  }

  const { data, error } = await query;

  if (error) throw error;

  return data.map((prayer) => ({
    id: prayer.id,
    collectionId: prayer.collection_id || undefined,
    title: prayer.title,
    excerpt: prayer.excerpt,
    fullText: prayer.full_text || undefined,
    isFavorite: prayer.is_favorite,
    sortOrder: prayer.sort_order,
    createdAt: new Date(prayer.created_at),
  })) as UserPrayer[];
}

export async function getFavoritePrayers(userId: string) {
  const { data, error } = await supabase
    .from('prayers')
    .select('*')
    .eq('user_id', userId)
    .eq('is_favorite', true)
    .order('sort_order', { ascending: true });

  if (error) throw error;

  return data.map((prayer) => ({
    id: prayer.id,
    collectionId: prayer.collection_id || undefined,
    title: prayer.title,
    excerpt: prayer.excerpt,
    fullText: prayer.full_text || undefined,
    isFavorite: prayer.is_favorite,
    sortOrder: prayer.sort_order,
    createdAt: new Date(prayer.created_at),
  })) as UserPrayer[];
}

export async function getUserPrayerById(prayerId: string) {
  const { data, error } = await supabase
    .from('prayers')
    .select('*')
    .eq('id', prayerId)
    .single();

  if (error) throw error;

  return {
    id: data.id,
    collectionId: data.collection_id || undefined,
    title: data.title,
    excerpt: data.excerpt,
    fullText: data.full_text || undefined,
    isFavorite: data.is_favorite,
    sortOrder: data.sort_order,
    createdAt: new Date(data.created_at),
  } as UserPrayer;
}

export async function createUserPrayer(
  userId: string,
  prayer: Omit<UserPrayer, 'id' | 'sortOrder' | 'createdAt'>
) {
  // Get the next sort_order
  const { data: existingItems } = await supabase
    .from('prayers')
    .select('sort_order')
    .eq('user_id', userId)
    .order('sort_order', { ascending: false })
    .limit(1);

  const nextSortOrder = existingItems && existingItems.length > 0
    ? existingItems[0].sort_order + 1
    : 1;

  const { data, error } = await supabase
    .from('prayers')
    .insert({
      user_id: userId,
      collection_id: prayer.collectionId || null,
      title: prayer.title,
      excerpt: prayer.excerpt,
      full_text: prayer.fullText || null,
      is_favorite: prayer.isFavorite,
      sort_order: nextSortOrder,
    })
    .select()
    .single();

  if (error) throw error;

  return {
    id: data.id,
    collectionId: data.collection_id || undefined,
    title: data.title,
    excerpt: data.excerpt,
    fullText: data.full_text || undefined,
    isFavorite: data.is_favorite,
    sortOrder: data.sort_order,
    createdAt: new Date(data.created_at),
  } as UserPrayer;
}

export async function updateUserPrayer(
  prayerId: string,
  updates: Partial<Omit<UserPrayer, 'id' | 'createdAt'>>
) {
  const updateData: Record<string, unknown> = {};
  if (updates.collectionId !== undefined) updateData.collection_id = updates.collectionId || null;
  if (updates.title !== undefined) updateData.title = updates.title;
  if (updates.excerpt !== undefined) updateData.excerpt = updates.excerpt;
  if (updates.fullText !== undefined) updateData.full_text = updates.fullText || null;
  if (updates.isFavorite !== undefined) updateData.is_favorite = updates.isFavorite;
  if (updates.sortOrder !== undefined) updateData.sort_order = updates.sortOrder;

  const { data, error } = await supabase
    .from('prayers')
    .update(updateData)
    .eq('id', prayerId)
    .select()
    .single();

  if (error) throw error;

  return {
    id: data.id,
    collectionId: data.collection_id || undefined,
    title: data.title,
    excerpt: data.excerpt,
    fullText: data.full_text || undefined,
    isFavorite: data.is_favorite,
    sortOrder: data.sort_order,
    createdAt: new Date(data.created_at),
  } as UserPrayer;
}

export async function deleteUserPrayer(prayerId: string) {
  const { error } = await supabase
    .from('prayers')
    .delete()
    .eq('id', prayerId);

  if (error) throw error;
}

// ============================================================================
// JOURNAL OPERATIONS
//
// A journal entry is a prayer_sessions row that carries text in journal_entry.
// There is no journal table: writing belongs to the prayer that produced it, so
// an entry can always say how long that prayer ran and what interrupted it.
// Migration 006 adds the partial index these queries run on.
// ============================================================================

/** How many entries one page of the Journal list holds. */
export const JOURNAL_PAGE_SIZE = 25;

/**
 * One page of the account's reflections, newest first.
 *
 * Paginated by `before` rather than by offset: entries are read newest-first
 * while new ones are still being written at that end, and an offset would skip
 * or repeat rows as the list grew under the user.
 */
export async function getJournalEntries(
  userId: string,
  options: { limit?: number; before?: Date } = {}
): Promise<JournalEntry[]> {
  const limit = options.limit ?? JOURNAL_PAGE_SIZE;

  let query = supabase
    .from('prayer_sessions')
    .select('id, started_at, duration, triggered_by, mode, journal_entry, tags')
    .eq('user_id', userId)
    .not('journal_entry', 'is', null)
    .order('started_at', { ascending: false })
    .limit(limit);

  if (options.before) {
    query = query.lt('started_at', options.before.toISOString());
  }

  const { data, error } = await query;

  if (error) throw error;

  return (data ?? [])
    .map((session) => ({
      id: session.id,
      startedAt: new Date(session.started_at),
      duration: storedMinutesToSeconds(session.duration),
      triggeredBy: session.triggered_by,
      mode: session.mode ?? undefined,
      text: (session.journal_entry ?? '').trim(),
      tags: session.tags ?? [],
    }))
    // An entry whitespace alone cannot be told apart from no entry, and the
    // column's NOT NULL check does not catch it.
    .filter((entry) => entry.text.length > 0) as JournalEntry[];
}

/**
 * How many reflections the account holds.
 *
 * A head-only count rather than reading the rows: Journey wants the number for
 * one line of text, and its history query deliberately does not select
 * journal_entry — pulling every entry's full text to count them would make the
 * heat map's query carry the whole journal.
 */
export async function countJournalEntries(userId: string): Promise<number> {
  const { count, error } = await supabase
    .from('prayer_sessions')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .not('journal_entry', 'is', null);

  if (error) throw error;
  return count ?? 0;
}

/** A single reflection, for the entry screen opened from the list. */
export async function getJournalEntry(sessionId: string): Promise<JournalEntry | null> {
  const { data, error } = await supabase
    .from('prayer_sessions')
    .select('id, started_at, duration, triggered_by, mode, journal_entry, tags')
    .eq('id', sessionId)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  return {
    id: data.id,
    startedAt: new Date(data.started_at),
    duration: storedMinutesToSeconds(data.duration),
    triggeredBy: data.triggered_by,
    mode: data.mode ?? undefined,
    text: (data.journal_entry ?? '').trim(),
    tags: data.tags ?? [],
  };
}

/** Saves an edit to an existing reflection. */
export async function updateJournalEntry(
  sessionId: string,
  updates: { text?: string; tags?: string[] }
) {
  const { error } = await supabase
    .from('prayer_sessions')
    .update({
      // Left undefined when the caller is not changing it, so the column keeps
      // what it had rather than being blanked.
      journal_entry: updates.text === undefined ? undefined : updates.text.trim() || null,
      tags: updates.tags,
    })
    .eq('id', sessionId);

  if (error) throw error;
}

/**
 * Deletes the writing, keeping the prayer.
 *
 * Clearing the column rather than deleting the row: the prayer really happened,
 * and removing it would silently take a day off the user's streak and their
 * totals as the price of deleting a reflection.
 */
export async function deleteJournalEntry(sessionId: string) {
  const { error } = await supabase
    .from('prayer_sessions')
    .update({ journal_entry: null })
    .eq('id', sessionId);

  if (error) throw error;
}

// ============================================================================
// SAVED VERSE OPERATIONS
//
// scripture_reflections cannot hold these: its reflection column is NOT NULL,
// and "keep this verse" is not a reflection. Table added in migration 006.
// ============================================================================

export async function getScriptureFavorites(userId: string): Promise<ScriptureFavorite[]> {
  const { data, error } = await supabase
    .from('scripture_favorites')
    .select('scripture_id, text, reference, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (error) throw error;

  return (data ?? []).map((row) => ({
    scriptureId: row.scripture_id,
    text: row.text,
    reference: row.reference,
    createdAt: new Date(row.created_at),
  }));
}

/**
 * Keeps a verse.
 *
 * The text and reference are stored alongside the id so a saved verse still
 * reads correctly if the shipped library is later re-worded or re-translated.
 * Upserted, because saving a verse twice is the same fact, not two of them.
 */
export async function addScriptureFavorite(
  userId: string,
  verse: { id: string; text: string; reference: string }
) {
  const { error } = await supabase.from('scripture_favorites').upsert(
    {
      user_id: userId,
      scripture_id: verse.id,
      text: verse.text,
      reference: verse.reference,
    },
    { onConflict: 'user_id,scripture_id' }
  );

  if (error) throw error;
}

export async function removeScriptureFavorite(userId: string, scriptureId: string) {
  const { error } = await supabase
    .from('scripture_favorites')
    .delete()
    .eq('user_id', userId)
    .eq('scripture_id', scriptureId);

  if (error) throw error;
}
