import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { colors } from '@/constants/colors';
import { useAppStore } from '@/store/useAppStore';
import { useAuthStore } from '@/store/useAuthStore';
import { usePrayerStore } from '@/store/usePrayerStore';
import { getUserPrayerById } from '@/lib/database';
import { removeAppShield } from '@/services/prayerInterruption';
import { getDailyScripture } from '@/lib/home';
import { JournalComposer } from '@/components/prayer/JournalComposer';
import { draftKeyFor, journalPromptFor } from '@/lib/journal';
import {
  MINIMUM_PRAYER_SECONDS,
  extendTarget,
  formatTimer,
  getPendingScheduledPrayer,
  getScheduledDurationMinutes,
  getSessionProgress,
} from '@/lib/prayerSession';
import { PrayerMode, UserPrayer } from '@/types';

/**
 * The app's one prayer session screen.
 *
 * It answers at /(modals)/active-prayer and serves both ways into a prayer:
 *
 *  - A scheduled prayer, via the lock screen in app/_layout.tsx. Apps are
 *    shielded, so completing the prayer is what unblocks them, and the prayer
 *    cannot be completed early. usePrayerStore holds which prayer this is.
 *  - A prayer the user chose, via Home and the intercept screen. Nothing is
 *    shielded; the only gate is MINIMUM_PRAYER_SECONDS.
 *
 * There used to be two screens for this — app/prayer-session.tsx for the first
 * path and this one for the second — which meant two timers, two ideas of how
 * long a prayer lasts, and only one of them able to unblock anything.
 */

/** Names this screen's hold on the screen lock, so it releases only its own. */
const KEEP_AWAKE_TAG = 'sacred-active-prayer';

const PROGRESS_DOTS = 5;

const MODES: { mode: PrayerMode; label: string; icon: 'volume-mute' | 'book' | 'create' }[] = [
  { mode: 'silent', label: 'Silent', icon: 'volume-mute' },
  { mode: 'scripture', label: 'Scripture', icon: 'book' },
  { mode: 'written', label: 'Journal', icon: 'create' },
];

export default function ActivePrayerScreen() {
  const router = useRouter();
  const {
    hideLockScreen,
    currentScheduleName,
    currentScheduleId,
    currentPrayerId,
    currentDuration,
  } = usePrayerStore();
  const { user } = useAuthStore();

  const completePrayer = useAppStore((state) => state.completePrayer);
  const dismissIntercept = useAppStore((state) => state.dismissIntercept);
  const prayerSchedule = useAppStore((state) => state.settings.prayerSchedule);
  const todaysPrayers = useAppStore((state) => state.todaysPrayers);

  /**
   * When the prayer began.
   *
   * Taken from the store's in-progress prayer when there is one, so returning
   * to this screen from Home resumes the prayer instead of restarting its
   * clock. Frozen at mount so completing the prayer — which clears
   * currentPrayer — cannot move the start time out from under the timer.
   */
  const [startedAt] = useState(
    () => useAppStore.getState().currentPrayer?.startedAt ?? new Date()
  );

  const [elapsedSeconds, setElapsedSeconds] = useState(() => secondsSince(startedAt));
  const [mode, setMode] = useState<PrayerMode>('silent');
  const [selectedPrayer, setSelectedPrayer] = useState<UserPrayer | null>(null);
  const [extendedTargetSeconds, setExtendedTargetSeconds] = useState<number | null>(null);
  const [saveError, setSaveError] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // What the user is writing, if they are. Held here rather than inside the
  // composer so switching mode to Scripture and back does not discard it, and
  // so completing the prayer can save it whichever mode is showing at the time.
  const [journalText, setJournalText] = useState('');
  const [journalTags, setJournalTags] = useState<string[]>([]);
  const [isDraftSaved, setIsDraftSaved] = useState(false);

  // Derived from the clock rather than counted up, so a tick the OS delays or
  // drops cannot make the prayer look shorter than it was.
  useEffect(() => {
    const interval = setInterval(() => setElapsedSeconds(secondsSince(startedAt)), 1000);
    return () => clearInterval(interval);
  }, [startedAt]);

  /**
   * Holds the screen awake for as long as the prayer is running.
   *
   * A silent prayer involves no touching, so the display would dim and the
   * phone lock part way through — the app asking for stillness and then
   * punishing it. Released when the session ends or the screen goes away.
   */
  const sessionActive = !saveError;
  useEffect(() => {
    if (!sessionActive) return;

    void activateKeepAwakeAsync(KEEP_AWAKE_TAG);
    return () => {
      void deactivateKeepAwake(KEEP_AWAKE_TAG);
    };
  }, [sessionActive]);

  /**
   * Brings back an unfinished entry for this same prayer.
   *
   * The user may well have left the app mid-sentence — this screen appears
   * because something interrupted them, and a notification or a stray swipe is
   * enough to take them away. Losing what they wrote the first time is enough
   * to stop them ever writing again, so the draft is parked on the device under
   * a key tied to when this prayer began.
   */
  useEffect(() => {
    let cancelled = false;

    AsyncStorage.getItem(draftKeyFor(startedAt))
      .then((stored) => {
        if (cancelled || !stored) return;

        const draft = parseDraft(stored);
        if (!draft) return;

        // Never overwrites typing that has already started: the read is async
        // and the user may have beaten it to the field.
        setJournalText((current) => (current.length > 0 ? current : draft.text));
        setJournalTags((current) => (current.length > 0 ? current : draft.tags));
        setIsDraftSaved(true);
      })
      .catch(() => {
        // A draft that cannot be read is not worth interrupting a prayer over.
      });

    return () => {
      cancelled = true;
    };
  }, [startedAt]);

  /**
   * Parks the draft a moment after typing stops.
   *
   * Debounced rather than written per keystroke, which would put a disk write
   * behind every letter.
   */
  useEffect(() => {
    if (journalText.length === 0 && journalTags.length === 0) return;

    const timer = setTimeout(() => {
      AsyncStorage.setItem(
        draftKeyFor(startedAt),
        JSON.stringify({ text: journalText, tags: journalTags })
      )
        .then(() => setIsDraftSaved(true))
        .catch(() => {
          // Storage being full must not break the prayer; the entry still saves
          // to the account when the prayer is completed.
        });
    }, 600);

    return () => clearTimeout(timer);
  }, [journalText, journalTags, startedAt]);

  const toggleJournalTag = useCallback((tag: string) => {
    setJournalTags((current) =>
      current.includes(tag) ? current.filter((value) => value !== tag) : [...current, tag]
    );
  }, []);

  // The schedule can name a prayer of the user's to pray; it opens on it.
  useEffect(() => {
    if (!currentPrayerId) return;

    let cancelled = false;
    getUserPrayerById(currentPrayerId)
      .then((prayer) => {
        if (cancelled || !prayer) return;
        setSelectedPrayer(prayer);
        setMode('scripture');
      })
      .catch((error) => console.error('Error fetching selected prayer:', error));

    return () => {
      cancelled = true;
    };
  }, [currentPrayerId]);

  // Leaving by any route, including swipe-back, ends the lock screen session.
  useEffect(() => () => hideLockScreen(), []);

  /**
   * How long the user must pray before they can finish.
   *
   * A scheduled prayer runs its set length, because that is what holds the
   * shield up. A prayer the user chose only has to clear the shortest prayer
   * that counts.
   */
  const scheduledSeconds = currentScheduleId ? Math.max(0, currentDuration) * 60 : 0;
  const requiredSeconds = currentScheduleId ? scheduledSeconds : MINIMUM_PRAYER_SECONDS;
  const remainingSeconds = Math.max(requiredSeconds - elapsedSeconds, 0);

  // The length this prayer is meant to run, which the progress indicator tracks.
  // Falls back to the prayer the day plan says is due, so a prayer the user
  // chose shows the same length the intercept screen just offered them.
  const pendingPrayer = useMemo(
    () => getPendingScheduledPrayer(prayerSchedule, todaysPrayers, new Date()),
    [prayerSchedule, todaysPrayers]
  );
  const baseTargetSeconds =
    (currentScheduleId && currentDuration > 0
      ? currentDuration
      : getScheduledDurationMinutes(pendingPrayer)) * 60;
  const targetSeconds = extendedTargetSeconds ?? baseTargetSeconds;

  const progress = getSessionProgress(elapsedSeconds, targetSeconds);
  const filledDots = Math.floor(progress * PROGRESS_DOTS);

  const dayKey = new Date().toDateString();
  const scripture = useMemo(() => getDailyScripture(new Date(dayKey)), [dayKey]);
  // Keyed to the verse the user has just been reading, so the question follows
  // the thought rather than interrupting it.
  const journalPrompt = useMemo(
    () => journalPromptFor(scripture.theme, new Date(dayKey)),
    [scripture.theme, dayKey]
  );

  const handleExtend = () => {
    setExtendedTargetSeconds(extendTarget(targetSeconds, elapsedSeconds));
  };

  const handleComplete = async () => {
    if (isSaving) return;

    // Checked before anything is recorded: an unauthenticated prayer has no
    // account to belong to, and the shield stays up rather than being lifted
    // for a session nothing can vouch for.
    if (!user) {
      setSaveError(true);
      return;
    }

    setIsSaving(true);

    // Sent whatever mode is showing: someone can write first and finish the
    // prayer in silence, and the writing is still theirs. Tags only travel with
    // an entry, because a tag on nothing has nothing to describe.
    const entry = journalText.trim();

    const saved = await completePrayer(user.id, {
      startedAt,
      durationSeconds: elapsedSeconds,
      mode,
      triggeredBy: currentScheduleName,
      tags: entry ? journalTags : [],
      journalEntry: entry || undefined,
    });

    // Unblocks whether or not the save worked. A Supabase outage must not leave
    // the user's apps shielded with no way out.
    if (currentScheduleId) {
      await removeAppShield(currentScheduleId).catch(() => {});
    }

    if (!saved) {
      // The draft stays on the device. The entry was not stored in the account,
      // so dropping it here would lose the writing outright.
      setIsSaving(false);
      setSaveError(true);
      return;
    }

    // Only once the account holds it.
    await AsyncStorage.removeItem(draftKeyFor(startedAt)).catch(() => {});

    router.replace('/(modals)/prayer-complete');
  };

  const handleLeave = () => {
    // The shield stays on — the user chose to leave without praying.
    dismissIntercept();
    hideLockScreen();
    router.back();
  };

  const handleErrorAcknowledged = () => {
    hideLockScreen();
    router.back();
  };

  if (saveError) {
    return (
      <LinearGradient colors={colors.gradient.activePrayer} style={styles.container}>
        <SafeAreaView style={[styles.safeArea, styles.centred]}>
          <Ionicons name="warning-outline" size={72} color={colors.text.secondary} />
          <Text style={styles.errorTitle}>Could not save session</Text>
          <Text style={styles.errorBody}>
            {currentScheduleId
              ? 'Your prayer time was not recorded. Your apps will be unblocked.'
              : 'Your prayer time was not recorded.'}
          </Text>
          <Pressable
            style={styles.primaryButton}
            onPress={handleErrorAcknowledged}
            accessibilityRole="button"
            accessibilityLabel="Dismiss the save error and go back"
          >
            <Text style={styles.primaryButtonText}>OK</Text>
          </Pressable>
        </SafeAreaView>
      </LinearGradient>
    );
  }

  return (
    <LinearGradient colors={colors.gradient.activePrayer} style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <KeyboardAvoidingView
          style={styles.safeArea}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
        >
          <View style={styles.header}>
            <Pressable
              onPress={handleLeave}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel="Leave prayer"
            >
              <Ionicons name="close" size={28} color={colors.text.primary} />
            </Pressable>
            <Text style={styles.headerTitle}>{currentScheduleName || 'Prayer Time'}</Text>
            <View style={styles.headerSpacer} />
          </View>

          <View style={styles.timerSection}>
            <Text style={styles.timer} accessibilityLabel={`${elapsedSeconds} seconds in prayer`}>
              {formatTimer(elapsedSeconds)}
            </Text>
            <Text style={styles.timerTarget}>of {formatTimer(targetSeconds)}</Text>
          </View>

          <View style={styles.progressRow}>
            {Array.from({ length: PROGRESS_DOTS }).map((_, index) => (
              <View
                key={index}
                style={[styles.progressDot, index < filledDots && styles.progressDotFilled]}
              />
            ))}
          </View>

          <View style={styles.modeRow}>
            {MODES.map(({ mode: value, label, icon }) => {
              const isActive = mode === value;
              return (
                <Pressable
                  key={value}
                  style={[styles.modeButton, isActive && styles.modeButtonActive]}
                  onPress={() => setMode(value)}
                  accessibilityRole="button"
                  accessibilityLabel={`Pray in ${label.toLowerCase()} mode`}
                  accessibilityState={{ selected: isActive }}
                >
                  <Ionicons
                    name={icon}
                    size={22}
                    color={isActive ? colors.background : colors.text.primary}
                  />
                  <Text style={[styles.modeLabel, isActive && styles.modeLabelActive]}>
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.contentCard}>
            {mode === 'silent' && (
              <View style={styles.silentContent}>
                <Ionicons name="hand-right" size={52} color={colors.accent.primary} />
                <Text style={styles.silentText}>
                  Take this time to pray in silence. Focus on God's presence and let your thoughts
                  become prayers.
                </Text>
              </View>
            )}

            {mode === 'scripture' && (
              <View style={styles.scriptureContent}>
                {selectedPrayer ? (
                  <>
                    <Text style={styles.prayerTitle}>{selectedPrayer.title}</Text>
                    <Text style={styles.scriptureText}>
                      {selectedPrayer.fullText || selectedPrayer.excerpt}
                    </Text>
                  </>
                ) : (
                  <>
                    <Text style={styles.scriptureText}>"{scripture.text}"</Text>
                    <Text style={styles.scriptureReference}>— {scripture.reference}</Text>
                  </>
                )}
              </View>
            )}

            {mode === 'written' && (
              <JournalComposer
                prompt={journalPrompt}
                value={journalText}
                onChangeText={setJournalText}
                tags={journalTags}
                onToggleTag={toggleJournalTag}
                isDraftSaved={isDraftSaved}
              />
            )}
          </View>

          {/*
            Writing survives a mode change, so say so: otherwise switching to
            Scripture looks like it threw the entry away.
          */}
          {mode !== 'written' && journalText.trim().length > 0 && (
            <Pressable
              style={styles.journalNotice}
              onPress={() => setMode('written')}
              accessibilityRole="button"
              accessibilityLabel="Back to your reflection"
            >
              <Ionicons name="create-outline" size={16} color={colors.accent.primary} />
              <Text style={styles.journalNoticeText}>
                Your reflection is kept and will be saved with this prayer
              </Text>
            </Pressable>
          )}

          <View style={styles.actions}>
            <Pressable
              style={[styles.primaryButton, remainingSeconds > 0 && styles.primaryButtonLocked]}
              onPress={handleComplete}
              disabled={remainingSeconds > 0 || isSaving}
              accessibilityRole="button"
              accessibilityLabel={
                remainingSeconds > 0
                  ? `Keep praying for another ${remainingSeconds} seconds`
                  : 'Finish this prayer'
              }
              accessibilityState={{ disabled: remainingSeconds > 0 || isSaving }}
            >
              <Text style={styles.primaryButtonText}>
                {remainingSeconds > 0 ? `Keep praying · ${formatTimer(remainingSeconds)}` : 'Amen'}
              </Text>
            </Pressable>

            <Pressable
              style={styles.extendButton}
              onPress={handleExtend}
              accessibilityRole="button"
              accessibilityLabel="Extend this prayer by five minutes"
            >
              <Text style={styles.extendText}>Extend prayer</Text>
            </Pressable>
          </View>
        </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </LinearGradient>
  );
}

function secondsSince(startedAt: Date): number {
  return Math.max(0, Math.floor((Date.now() - startedAt.getTime()) / 1000));
}

/** A parked draft, or null if what was stored is unusable. */
function parseDraft(stored: string): { text: string; tags: string[] } | null {
  try {
    const parsed = JSON.parse(stored) as { text?: unknown; tags?: unknown };
    const text = typeof parsed.text === 'string' ? parsed.text : '';
    const tags = Array.isArray(parsed.tags)
      ? parsed.tags.filter((tag): tag is string => typeof tag === 'string')
      : [];

    if (!text && tags.length === 0) return null;
    return { text, tags };
  } catch {
    return null;
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
  },
  centred: {
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
    gap: 16,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingBottom: 20,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 12,
    marginBottom: 28,
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '600',
    color: colors.text.primary,
  },
  headerSpacer: {
    width: 28,
  },
  timerSection: {
    alignItems: 'center',
    marginBottom: 20,
  },
  timer: {
    fontSize: 64,
    fontWeight: '200',
    color: colors.text.primary,
    letterSpacing: 4,
    fontVariant: ['tabular-nums'],
  },
  timerTarget: {
    fontSize: 14,
    color: colors.text.tertiary,
    marginTop: 4,
  },
  progressRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 28,
  },
  progressDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.border,
  },
  progressDotFilled: {
    backgroundColor: colors.accent.primary,
  },
  modeRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 24,
  },
  modeButton: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: colors.border,
  },
  modeButtonActive: {
    backgroundColor: colors.accent.primary,
    borderColor: colors.accent.primary,
  },
  modeLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.text.primary,
  },
  modeLabelActive: {
    color: colors.background,
  },
  contentCard: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: 24,
    marginBottom: 24,
    minHeight: 200,
    justifyContent: 'center',
  },
  silentContent: {
    alignItems: 'center',
    gap: 18,
  },
  silentText: {
    fontSize: 16,
    lineHeight: 24,
    color: colors.text.secondary,
    textAlign: 'center',
  },
  journalNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: colors.accent.primaryLight,
  },
  journalNoticeText: {
    flex: 1,
    fontSize: 13,
    color: colors.text.secondary,
  },
  scriptureContent: {
    gap: 14,
  },
  prayerTitle: {
    fontSize: 21,
    fontWeight: '600',
    color: colors.text.primary,
    textAlign: 'center',
  },
  scriptureText: {
    fontSize: 19,
    lineHeight: 29,
    color: colors.text.primary,
    fontStyle: 'italic',
    textAlign: 'center',
  },
  scriptureReference: {
    fontSize: 14,
    color: colors.text.tertiary,
    textAlign: 'center',
  },
  actions: {
    marginTop: 'auto',
  },
  primaryButton: {
    backgroundColor: colors.accent.primary,
    borderRadius: 9999,
    paddingVertical: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButtonLocked: {
    backgroundColor: colors.surfaceElevated,
  },
  primaryButtonText: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.text.primary,
  },
  extendButton: {
    paddingVertical: 16,
    alignItems: 'center',
  },
  extendText: {
    fontSize: 14,
    color: colors.text.tertiary,
  },
  errorTitle: {
    fontSize: 24,
    fontWeight: '700',
    color: colors.text.primary,
    textAlign: 'center',
  },
  errorBody: {
    fontSize: 16,
    lineHeight: 24,
    color: colors.text.secondary,
    textAlign: 'center',
    marginBottom: 16,
  },
});
