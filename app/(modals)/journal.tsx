import React, { useCallback, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  TextInput,
  ActivityIndicator,
  Share,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { colors } from '@/constants/colors';
import { useAuthStore } from '@/store/useAuthStore';
import { JournalEntry } from '@/types';
import { getJournalEntries, JOURNAL_PAGE_SIZE } from '@/lib/database';
import {
  countByTag,
  entriesToPlainText,
  filterEntries,
  formatEntryDate,
  groupEntriesByMonth,
} from '@/lib/journal';

type LoadState = 'loading' | 'ready' | 'error';

/**
 * Everything the user has written, newest first.
 *
 * This screen is the other half of the journal: before it existed, the entry
 * box would have written into a column nothing could ever read back, which is
 * a worse outcome than no journal at all — the app would have asked people for
 * their private words and then swallowed them.
 *
 * Reads the session table directly rather than going through the store: the
 * store holds today, and a journal that only went back to midnight would be
 * pointless.
 */
export default function JournalScreen() {
  const router = useRouter();
  const userId = useAuthStore((state) => state.user?.id);

  const [entries, setEntries] = useState<JournalEntry[]>([]);
  const [state, setState] = useState<LoadState>('loading');
  const [query, setQuery] = useState('');
  const [tag, setTag] = useState<string | null>(null);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);

  // Re-read on focus: finishing a prayer adds an entry, and coming back to a
  // stale list would make the reflection just written look lost.
  useFocusEffect(
    useCallback(() => {
      if (!userId) {
        setEntries([]);
        setState('ready');
        setHasMore(false);
        return;
      }

      let active = true;
      setState('loading');

      getJournalEntries(userId)
        .then((page) => {
          if (!active) return;
          setEntries(page);
          setHasMore(page.length === JOURNAL_PAGE_SIZE);
          setState('ready');
        })
        .catch((error) => {
          console.warn('Could not read reflections:', error);
          if (!active) return;
          setEntries([]);
          setState('error');
        });

      return () => {
        active = false;
      };
    }, [userId])
  );

  const loadMore = async () => {
    const oldest = entries[entries.length - 1];
    if (!userId || !oldest || isLoadingMore || !hasMore) return;

    setIsLoadingMore(true);
    try {
      const page = await getJournalEntries(userId, { before: oldest.startedAt });
      setEntries((current) => [...current, ...page]);
      setHasMore(page.length === JOURNAL_PAGE_SIZE);
    } catch (error) {
      console.warn('Could not read more reflections:', error);
      setHasMore(false);
    } finally {
      setIsLoadingMore(false);
    }
  };

  const visible = useMemo(() => filterEntries(entries, { query, tag }), [entries, query, tag]);
  const months = useMemo(() => groupEntriesByMonth(visible), [visible]);
  const tagCounts = useMemo(() => countByTag(entries), [entries]);
  const tags = useMemo(
    () => Object.keys(tagCounts).sort((a, b) => tagCounts[b] - tagCounts[a]),
    [tagCounts]
  );

  /**
   * Hands the whole journal over as plain text.
   *
   * A journal the user cannot get out of the app is not really theirs. Uses the
   * system share sheet, so it needs no new dependency and nothing is uploaded.
   */
  const handleExport = async () => {
    try {
      await Share.share({ message: entriesToPlainText(entries) });
    } catch (error) {
      console.warn('Could not share reflections:', error);
    }
  };

  const isFiltering = query.trim().length > 0 || tag !== null;

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Pressable
          onPress={() => router.back()}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel="Close reflections"
        >
          <Ionicons name="close" size={26} color={colors.text.primary} />
        </Pressable>
        <Text style={styles.headerTitle}>Reflections</Text>
        {entries.length > 0 ? (
          <Pressable
            onPress={handleExport}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel="Export your reflections"
          >
            <Ionicons name="share-outline" size={22} color={colors.text.secondary} />
          </Pressable>
        ) : (
          <View style={styles.headerSpacer} />
        )}
      </View>

      {entries.length > 0 && (
        <>
          <View style={styles.searchRow}>
            <Ionicons name="search" size={16} color={colors.text.tertiary} />
            <TextInput
              style={styles.searchInput}
              value={query}
              onChangeText={setQuery}
              placeholder="Search your reflections"
              placeholderTextColor={colors.text.tertiary}
              selectionColor={colors.accent.primary}
              autoCorrect={false}
              accessibilityLabel="Search your reflections"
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

          {tags.length > 0 && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.tagScroll}
              contentContainerStyle={styles.tagRow}
            >
              {tags.map((name) => {
                const isActive = tag === name;
                return (
                  <Pressable
                    key={name}
                    onPress={() => setTag(isActive ? null : name)}
                    style={[styles.tagChip, isActive && styles.tagChipActive]}
                    accessibilityRole="button"
                    accessibilityLabel={`Show reflections tagged ${name}`}
                    accessibilityState={{ selected: isActive }}
                  >
                    <Text style={[styles.tagChipText, isActive && styles.tagChipTextActive]}>
                      {name} · {tagCounts[name]}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          )}
        </>
      )}

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {state === 'loading' && entries.length === 0 && (
          <ActivityIndicator color={colors.accent.primary} style={styles.loader} />
        )}

        {state === 'error' && (
          <Text style={styles.notice}>We could not read your reflections just now.</Text>
        )}

        {state === 'ready' && entries.length === 0 && (
          <View style={styles.empty}>
            <Ionicons name="create-outline" size={44} color={colors.text.tertiary} />
            <Text style={styles.emptyTitle}>Nothing written yet</Text>
            <Text style={styles.emptyBody}>
              Choose Journal during a prayer and whatever you write is kept here, with the prayer it
              belongs to.
            </Text>
          </View>
        )}

        {state === 'ready' && entries.length > 0 && visible.length === 0 && (
          <Text style={styles.notice}>Nothing matches that.</Text>
        )}

        {months.map((month) => (
          <View key={month.key} style={styles.month}>
            <Text style={styles.monthLabel}>{month.label}</Text>

            {month.entries.map((entry) => (
              <Pressable
                key={entry.id}
                style={styles.entryCard}
                onPress={() =>
                  router.push({
                    pathname: '/(modals)/journal-entry',
                    params: { sessionId: entry.id },
                  })
                }
                accessibilityRole="button"
                accessibilityLabel={`Reflection from ${formatEntryDate(entry.startedAt)}`}
              >
                <View style={styles.entryMeta}>
                  <Text style={styles.entryDate}>{formatEntryDate(entry.startedAt)}</Text>
                  {entry.triggeredBy && (
                    <Text style={styles.entryTrigger} numberOfLines={1}>
                      {entry.triggeredBy}
                    </Text>
                  )}
                </View>

                <Text style={styles.entryText} numberOfLines={3}>
                  {entry.text}
                </Text>

                {entry.tags.length > 0 && (
                  <Text style={styles.entryTags}>{entry.tags.join(' · ')}</Text>
                )}
              </Pressable>
            ))}
          </View>
        ))}

        {/*
          Only offered when the list is complete: paging while a search is
          narrowing the results would load rows the user cannot see and look
          like it had done nothing.
        */}
        {state === 'ready' && hasMore && !isFiltering && (
          <Pressable
            style={styles.loadMore}
            onPress={loadMore}
            disabled={isLoadingMore}
            accessibilityRole="button"
            accessibilityLabel="Load older reflections"
          >
            {isLoadingMore ? (
              <ActivityIndicator color={colors.accent.primary} />
            ) : (
              <Text style={styles.loadMoreText}>Load older</Text>
            )}
          </Pressable>
        )}

        {isFiltering && hasMore && (
          <Text style={styles.notice}>
            Searching what has loaded so far. Clear the search to load older reflections.
          </Text>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 16,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.text.primary,
  },
  headerSpacer: {
    width: 22,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 20,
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
  // A horizontal ScrollView grows to fill the column it sits in, which left
  // a tall gap between the tags and the first entry. It is one row of chips.
  tagScroll: {
    flexGrow: 0,
  },
  tagRow: {
    gap: 8,
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  tagChip: {
    height: 32,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tagChipActive: {
    backgroundColor: colors.accent.primary,
    borderColor: 'transparent',
  },
  tagChipText: {
    fontSize: 13,
    fontWeight: '500',
    color: colors.text.secondary,
  },
  tagChipTextActive: {
    color: '#FFFFFF',
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 48,
  },
  loader: {
    marginTop: 40,
  },
  notice: {
    fontSize: 14,
    lineHeight: 21,
    color: colors.text.tertiary,
    textAlign: 'center',
    marginTop: 24,
  },
  empty: {
    alignItems: 'center',
    gap: 12,
    marginTop: 64,
    paddingHorizontal: 24,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.text.primary,
  },
  emptyBody: {
    fontSize: 14,
    lineHeight: 21,
    color: colors.text.secondary,
    textAlign: 'center',
  },
  month: {
    marginBottom: 28,
  },
  monthLabel: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    color: colors.text.tertiary,
    marginBottom: 12,
  },
  entryCard: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    marginBottom: 12,
    gap: 8,
  },
  entryMeta: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  entryDate: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.text.secondary,
  },
  entryTrigger: {
    flexShrink: 1,
    fontSize: 12,
    color: colors.accent.primary,
  },
  entryText: {
    fontSize: 15,
    lineHeight: 23,
    color: colors.text.primary,
  },
  entryTags: {
    fontSize: 12,
    color: colors.text.tertiary,
  },
  loadMore: {
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadMoreText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text.secondary,
  },
});
