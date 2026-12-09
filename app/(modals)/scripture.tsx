import React, { useCallback, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  TextInput,
  ActivityIndicator,
  Alert,
  Share,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { colors } from '@/constants/colors';
import { useAuthStore } from '@/store/useAuthStore';
import { Scripture } from '@/types';
import { scriptures } from '@/constants/scriptures';
import { getDailyScripture } from '@/lib/home';
import { availableThemes, filterScriptures, scriptureToPlainText } from '@/lib/scripture';
import {
  addScriptureFavorite,
  createScriptureReflection,
  getScriptureFavorites,
  removeScriptureFavorite,
} from '@/lib/database';

type Tab = 'today' | 'library' | 'saved';

const TABS: { id: Tab; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: 'library', label: 'Library' },
  { id: 'saved', label: 'Saved' },
];

/**
 * The scripture screen the app did not have.
 *
 * Before this, the verse of the day appeared on Home as a chip and there was
 * nowhere to go from it: no way to read it in full, keep it, write about it, or
 * see any of the others. The library itself was six verses long, so the "verse
 * of the day" was really a verse of the week.
 */
export default function ScriptureScreen() {
  const router = useRouter();
  const userId = useAuthStore((state) => state.user?.id);

  const [tab, setTab] = useState<Tab>('today');
  const [query, setQuery] = useState('');
  const [theme, setTheme] = useState<string | null>(null);
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [reflection, setReflection] = useState('');
  const [isSavingReflection, setIsSavingReflection] = useState(false);
  const [reflectionSaved, setReflectionSaved] = useState(false);

  const dayKey = new Date().toDateString();
  const today = useMemo(() => getDailyScripture(new Date(dayKey)), [dayKey]);
  const themes = useMemo(() => availableThemes(), []);

  useFocusEffect(
    useCallback(() => {
      if (!userId) {
        setSavedIds([]);
        return;
      }

      let active = true;

      getScriptureFavorites(userId)
        .then((favorites) => {
          if (active) setSavedIds(favorites.map((favorite) => favorite.scriptureId));
        })
        .catch((error) => console.warn('Could not read saved verses:', error));

      return () => {
        active = false;
      };
    }, [userId])
  );

  /**
   * Keeps or releases a verse.
   *
   * The list is updated before the write lands and rolled back if it fails: a
   * heart that does not fill until the network answers reads as a broken
   * button.
   */
  const toggleSaved = async (verse: Scripture) => {
    if (!userId) {
      Alert.alert('Sign in to save', 'Saved verses are kept in your account.');
      return;
    }

    const wasSaved = savedIds.includes(verse.id);
    setSavedIds((current) =>
      wasSaved ? current.filter((id) => id !== verse.id) : [...current, verse.id]
    );

    try {
      if (wasSaved) {
        await removeScriptureFavorite(userId, verse.id);
      } else {
        await addScriptureFavorite(userId, verse);
      }
    } catch (error) {
      console.warn('Could not change saved verses:', error);
      setSavedIds((current) =>
        wasSaved ? [...current, verse.id] : current.filter((id) => id !== verse.id)
      );
      // Said out loud rather than only rolling the heart back: a heart that
      // fills and then empties again looks like a broken button, and the user
      // has no way to tell that nothing was kept.
      Alert.alert(
        wasSaved ? 'Not removed' : 'Not saved',
        'Your saved verses could not be changed just now.'
      );
    }
  };

  /**
   * Writes a reflection on the day's verse.
   *
   * These go to scripture_reflections, the table that has existed since the
   * first migration with full read and write functions and no caller at all.
   * A reflection on a verse is not a prayer journal entry — it belongs to the
   * verse, not to a prayer session — so the two stay in their own places.
   */
  const handleSaveReflection = async () => {
    const written = reflection.trim();
    if (!written) return;

    if (!userId) {
      Alert.alert('Sign in to write', 'Reflections are kept in your account.');
      return;
    }

    setIsSavingReflection(true);
    try {
      await createScriptureReflection(userId, {
        scriptureId: today.id,
        text: today.text,
        reference: today.reference,
        reflection: written,
        isFavorite: false,
      });
      setReflection('');
      setReflectionSaved(true);
    } catch (error) {
      console.warn('Could not save this reflection:', error);
      Alert.alert('Not saved', 'Your reflection could not be saved just now.');
    } finally {
      setIsSavingReflection(false);
    }
  };

  const handleShare = async (verse: Scripture) => {
    try {
      await Share.share({ message: scriptureToPlainText(verse) });
    } catch (error) {
      console.warn('Could not share this verse:', error);
    }
  };

  const listed = useMemo(
    () =>
      filterScriptures({
        query,
        theme,
        savedOnly: tab === 'saved',
        savedIds,
      }),
    [query, theme, tab, savedIds]
  );

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.header}>
          <Pressable
            onPress={() => router.back()}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel="Close scripture"
          >
            <Ionicons name="close" size={26} color={colors.text.primary} />
          </Pressable>
          <Text style={styles.headerTitle}>Scripture</Text>
          <View style={styles.headerSpacer} />
        </View>

        <View style={styles.tabRow}>
          {TABS.map(({ id, label }) => {
            const isActive = tab === id;
            return (
              <Pressable
                key={id}
                onPress={() => setTab(id)}
                style={[styles.tab, isActive && styles.tabActive]}
                accessibilityRole="button"
                accessibilityLabel={`Show ${label.toLowerCase()}`}
                accessibilityState={{ selected: isActive }}
              >
                <Text style={[styles.tabText, isActive && styles.tabTextActive]}>{label}</Text>
              </Pressable>
            );
          })}
        </View>

        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {tab === 'today' && (
            <>
              <View style={styles.todayCard}>
                <Text style={styles.todayLabel}>VERSE OF THE DAY</Text>
                <Text style={styles.todayVerse}>&ldquo;{today.text}&rdquo;</Text>
                <Text style={styles.todayReference}>
                  {today.reference} · {today.translation}
                </Text>

                {today.whyToday && (
                  <View style={styles.why}>
                    <Text style={styles.whyLabel}>WHY TODAY</Text>
                    <Text style={styles.whyText}>{today.whyToday}</Text>
                  </View>
                )}

                <View style={styles.todayActions}>
                  <Pressable
                    style={styles.action}
                    onPress={() => toggleSaved(today)}
                    accessibilityRole="button"
                    accessibilityLabel={
                      savedIds.includes(today.id) ? 'Remove this verse from saved' : 'Save this verse'
                    }
                    accessibilityState={{ selected: savedIds.includes(today.id) }}
                  >
                    <Ionicons
                      name={savedIds.includes(today.id) ? 'heart' : 'heart-outline'}
                      size={20}
                      color={
                        savedIds.includes(today.id)
                          ? colors.accent.destructive
                          : colors.text.secondary
                      }
                    />
                    <Text style={styles.actionText}>
                      {savedIds.includes(today.id) ? 'Saved' : 'Save'}
                    </Text>
                  </Pressable>

                  <Pressable
                    style={styles.action}
                    onPress={() => handleShare(today)}
                    accessibilityRole="button"
                    accessibilityLabel="Share this verse"
                  >
                    <Ionicons name="share-outline" size={20} color={colors.text.secondary} />
                    <Text style={styles.actionText}>Share</Text>
                  </Pressable>
                </View>
              </View>

              <View style={styles.reflectCard}>
                <Text style={styles.reflectTitle}>Write about this verse</Text>
                <TextInput
                  style={styles.reflectInput}
                  value={reflection}
                  onChangeText={(value) => {
                    setReflection(value);
                    setReflectionSaved(false);
                  }}
                  multiline
                  textAlignVertical="top"
                  maxLength={2000}
                  placeholder="What does this say to you today?"
                  placeholderTextColor={colors.text.tertiary}
                  selectionColor={colors.accent.primary}
                  accessibilityLabel="Your reflection on this verse"
                />

                <Pressable
                  style={[
                    styles.reflectButton,
                    reflection.trim().length === 0 && styles.reflectButtonDisabled,
                  ]}
                  onPress={handleSaveReflection}
                  disabled={reflection.trim().length === 0 || isSavingReflection}
                  accessibilityRole="button"
                  accessibilityLabel="Save your reflection on this verse"
                >
                  {isSavingReflection ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.reflectButtonText}>
                      {reflectionSaved ? 'Saved' : 'Save reflection'}
                    </Text>
                  )}
                </Pressable>
              </View>

              <Pressable
                style={styles.journalLink}
                onPress={() => router.push('/(modals)/journal')}
                accessibilityRole="button"
                accessibilityLabel="Open your reflections"
              >
                <Ionicons name="book-outline" size={18} color={colors.accent.primary} />
                <Text style={styles.journalLinkText}>Read what you have written</Text>
                <Ionicons name="chevron-forward" size={16} color={colors.text.tertiary} />
              </Pressable>
            </>
          )}

          {tab !== 'today' && (
            <>
              <View style={styles.searchRow}>
                <Ionicons name="search" size={16} color={colors.text.tertiary} />
                <TextInput
                  style={styles.searchInput}
                  value={query}
                  onChangeText={setQuery}
                  placeholder="Search verses"
                  placeholderTextColor={colors.text.tertiary}
                  selectionColor={colors.accent.primary}
                  autoCorrect={false}
                  accessibilityLabel="Search verses"
                />
                {query.length > 0 && (
                  <Pressable
                    onPress={() => setQuery('')}
                    hitSlop={10}
                    accessibilityRole="button"
                    accessibilityLabel="Clear the search"
                  >
                    <Ionicons name="close-circle" size={16} color={colors.text.tertiary} />
                  </Pressable>
                )}
              </View>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.themeRow}
              >
                {themes.map((name) => {
                  const isActive = theme === name;
                  return (
                    <Pressable
                      key={name}
                      onPress={() => setTheme(isActive ? null : name)}
                      style={[styles.themeChip, isActive && styles.themeChipActive]}
                      accessibilityRole="button"
                      accessibilityLabel={`Show verses about ${name}`}
                      accessibilityState={{ selected: isActive }}
                    >
                      <Text style={[styles.themeText, isActive && styles.themeTextActive]}>
                        {name}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>

              <Text style={styles.count}>
                {tab === 'saved'
                  ? `${listed.length} saved`
                  : `${listed.length} of ${scriptures.length} verses`}
              </Text>

              {listed.length === 0 && (
                <Text style={styles.notice}>
                  {tab === 'saved'
                    ? 'No saved verses yet. Tap the heart on a verse to keep it.'
                    : 'No verses match that.'}
                </Text>
              )}

              {listed.map((verse) => {
                const isSaved = savedIds.includes(verse.id);
                return (
                  <View key={verse.id} style={styles.verseCard}>
                    <Text style={styles.verseText}>&ldquo;{verse.text}&rdquo;</Text>
                    <View style={styles.verseFooter}>
                      <View style={styles.verseMeta}>
                        <Text style={styles.verseReference}>{verse.reference}</Text>
                        <Text style={styles.verseTheme}>
                          {verse.translation} · {verse.theme}
                        </Text>
                      </View>

                      <Pressable
                        onPress={() => toggleSaved(verse)}
                        hitSlop={10}
                        accessibilityRole="button"
                        accessibilityLabel={
                          isSaved
                            ? `Remove ${verse.reference} from saved`
                            : `Save ${verse.reference}`
                        }
                        accessibilityState={{ selected: isSaved }}
                      >
                        <Ionicons
                          name={isSaved ? 'heart' : 'heart-outline'}
                          size={20}
                          color={isSaved ? colors.accent.destructive : colors.text.tertiary}
                        />
                      </Pressable>
                    </View>
                  </View>
                );
              })}
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  flex: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 12,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.text.primary,
  },
  headerSpacer: {
    width: 26,
  },
  tabRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 20,
    paddingBottom: 8,
  },
  tab: {
    flex: 1,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabActive: {
    backgroundColor: colors.accent.primary,
    borderColor: 'transparent',
  },
  tabText: {
    fontSize: 14,
    fontWeight: '500',
    color: colors.text.secondary,
  },
  tabTextActive: {
    color: '#FFFFFF',
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 48,
  },
  todayCard: {
    backgroundColor: colors.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 20,
  },
  todayLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: colors.text.secondary,
    marginBottom: 12,
  },
  todayVerse: {
    fontSize: 20,
    lineHeight: 30,
    fontWeight: '500',
    color: colors.text.primary,
    marginBottom: 10,
  },
  todayReference: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.accent.primary,
  },
  why: {
    marginTop: 16,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
  },
  whyLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: colors.text.tertiary,
    marginBottom: 6,
  },
  whyText: {
    fontSize: 14,
    lineHeight: 21,
    color: colors.text.secondary,
  },
  todayActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 18,
  },
  action: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 42,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  actionText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text.secondary,
  },
  reflectCard: {
    marginTop: 16,
    backgroundColor: colors.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 20,
  },
  reflectTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text.primary,
    marginBottom: 12,
  },
  reflectInput: {
    minHeight: 110,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 10,
    fontSize: 15,
    lineHeight: 23,
    color: colors.text.primary,
  },
  reflectButton: {
    marginTop: 12,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.accent.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reflectButtonDisabled: {
    opacity: 0.4,
  },
  reflectButtonText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  journalLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 16,
    paddingHorizontal: 16,
    height: 50,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  journalLinkText: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
    color: colors.text.primary,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    height: 42,
    borderRadius: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    color: colors.text.primary,
  },
  themeRow: {
    gap: 8,
    paddingVertical: 12,
  },
  themeChip: {
    height: 32,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  themeChipActive: {
    backgroundColor: colors.accent.primary,
    borderColor: 'transparent',
  },
  themeText: {
    fontSize: 13,
    fontWeight: '500',
    color: colors.text.secondary,
  },
  themeTextActive: {
    color: '#FFFFFF',
  },
  count: {
    fontSize: 12,
    color: colors.text.tertiary,
    marginBottom: 12,
  },
  notice: {
    fontSize: 14,
    lineHeight: 21,
    color: colors.text.tertiary,
    textAlign: 'center',
    marginTop: 24,
  },
  verseCard: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    marginBottom: 12,
  },
  verseText: {
    fontSize: 16,
    lineHeight: 25,
    color: colors.text.primary,
    marginBottom: 12,
  },
  verseFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  verseMeta: {
    flex: 1,
  },
  verseReference: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.accent.primary,
  },
  verseTheme: {
    fontSize: 12,
    color: colors.text.tertiary,
    marginTop: 2,
  },
});
