import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { colors } from '@/constants/colors';
import { useAuthStore } from '@/store/useAuthStore';
import { BookPicker } from '@/components/bible/BookPicker';
import { ChapterText } from '@/components/bible/ChapterText';
import { PickerModal } from '@/components/bible/PickerModal';
import {
  BibleBook,
  BibleChapter,
  BibleTranslation,
  FIRST_CHAPTER_ID,
  adjacentLabel,
  parseChapter,
  pickTranslation,
  stripMarkup,
} from '@/lib/bible';
import {
  BibleError,
  ReadingPosition,
  getBibleBooks,
  getBibleChapter,
  getBibleTranslations,
  loadReadingPosition,
  saveReadingPosition,
} from '@/services/bibleApi';

function messageFor(error: unknown): string {
  const reason = error instanceof BibleError ? error.reason : 'unavailable';
  if (reason === 'not_configured') return 'The Bible is not available yet. Please try again later.';
  if (reason === 'unauthorized') return 'Your sign-in has expired. Sign out and sign in again.';
  return 'Could not load the Bible. Check your connection and try again.';
}

export default function BibleScreen() {
  const router = useRouter();
  const userId = useAuthStore((state) => state.user?.id);
  const scrollRef = useRef<ScrollView>(null);

  const [translations, setTranslations] = useState<BibleTranslation[]>([]);
  const [position, setPosition] = useState<ReadingPosition | null>(null);
  const [books, setBooks] = useState<BibleBook[]>([]);
  const [chapter, setChapter] = useState<BibleChapter | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [picker, setPicker] = useState<'books' | 'translations' | null>(null);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    (async () => {
      try {
        const [list, saved] = await Promise.all([getBibleTranslations(), loadReadingPosition()]);
        const translation = pickTranslation(list, saved?.bibleId);
        if (!active || !translation) return;
        setTranslations(list);
        // On a retry the reader is already somewhere; stay there.
        setPosition(
          (current) =>
            current ?? { bibleId: translation.id, chapterId: saved?.chapterId ?? FIRST_CHAPTER_ID }
        );
      } catch (e) {
        if (active) setError(messageFor(e));
      }
    })();
    return () => {
      active = false;
    };
  }, [userId, attempt]);

  useEffect(() => {
    if (!position) return;
    let active = true;
    setChapter(null);
    setError(null);
    getBibleChapter(position.bibleId, position.chapterId)
      .then((loaded) => {
        if (!active) return;
        setChapter(loaded);
        saveReadingPosition(position);
        scrollRef.current?.scrollTo?.({ y: 0, animated: false });
      })
      .catch((e) => active && setError(messageFor(e)));
    return () => {
      active = false;
    };
  }, [position, attempt]);

  const bibleId = position?.bibleId;
  useEffect(() => {
    if (!bibleId) return;
    let active = true;
    getBibleBooks(bibleId)
      .then((loaded) => active && setBooks(loaded))
      // Reading still works without the list; retrying loads it again.
      .catch(() => active && setBooks([]));
    return () => {
      active = false;
    };
  }, [bibleId, attempt]);

  const retry = useCallback(() => {
    setError(null);
    setAttempt((n) => n + 1);
  }, []);

  const openChapter = (chapterId: string) =>
    setPosition((current) => current && { ...current, chapterId });

  const blocks = useMemo(() => parseChapter(chapter?.content), [chapter]);
  const translation = translations.find((t) => t.id === bibleId);

  if (!userId) {
    return (
      <SafeAreaView style={[styles.screen, styles.center]} edges={['top']}>
        <Text style={styles.message}>Sign in to read the Bible.</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.reference}
          onPress={() => setPicker('books')}
          disabled={!books.length}
          accessibilityRole="button"
          accessibilityLabel="Choose book and chapter"
        >
          <Text style={styles.title} numberOfLines={1}>
            {chapter?.reference ?? 'Bible'}
          </Text>
          <Ionicons name="chevron-down" size={18} color={colors.text.secondary} />
        </TouchableOpacity>
        {translation && (
          <TouchableOpacity
            style={styles.pill}
            onPress={() => setPicker('translations')}
            accessibilityRole="button"
            accessibilityLabel={`Translation, ${translation.abbreviation}`}
          >
            <Text style={styles.pillText}>{translation.abbreviation}</Text>
          </TouchableOpacity>
        )}
      </View>

      {error ? (
        <View style={styles.center}>
          <Text style={styles.message}>{error}</Text>
          <TouchableOpacity style={styles.pill} onPress={retry} accessibilityRole="button">
            <Text style={styles.pillText}>Try again</Text>
          </TouchableOpacity>
        </View>
      ) : !chapter ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.accent.primary} />
        </View>
      ) : (
        <ScrollView ref={scrollRef} contentContainerStyle={styles.content}>
          <ChapterText blocks={blocks} />

          <View style={styles.nav}>
            {(
              [
                ['Previous chapter', chapter.previousId, 'chevron-back'],
                ['Next chapter', chapter.nextId, 'chevron-forward'],
              ] as const
            ).map(([label, id, icon]) => (
              <TouchableOpacity
                key={label}
                style={[styles.navButton, !id && styles.hidden]}
                disabled={!id}
                onPress={() => id && openChapter(id)}
                accessibilityRole="button"
                accessibilityLabel={label}
              >
                <Ionicons name={icon} size={18} color={colors.text.primary} />
                <Text style={styles.navText}>{(id && adjacentLabel(books, id)) ?? ''}</Text>
              </TouchableOpacity>
            ))}
          </View>

          {/* Required by the translations' terms on every page of text. */}
          <Text style={styles.credit}>{stripMarkup(chapter.copyright)}</Text>
          <TouchableOpacity
            onPress={() => router.push('/(modals)/bible-copyright')}
            accessibilityRole="link"
          >
            <Text style={styles.link}>Copyright information</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => Linking.openURL('https://api.bible')}
            accessibilityRole="link"
          >
            <Text style={styles.link}>Scripture provided by API.Bible</Text>
          </TouchableOpacity>
        </ScrollView>
      )}

      <BookPicker
        visible={picker === 'books'}
        books={books}
        onClose={() => setPicker(null)}
        onSelect={openChapter}
      />
      <PickerModal
        visible={picker === 'translations'}
        title="Translation"
        onClose={() => setPicker(null)}
      >
        {translations.map((t) => (
          <TouchableOpacity
            key={t.id}
            style={styles.option}
            onPress={() => {
              setPicker(null);
              setPosition((current) => current && { ...current, bibleId: t.id });
            }}
            accessibilityRole="button"
            accessibilityState={{ selected: t.id === bibleId }}
          >
            <View style={styles.flex}>
              <Text style={styles.optionTitle}>{t.abbreviation}</Text>
              <Text style={styles.optionName}>{t.name}</Text>
            </View>
            {t.id === bibleId && (
              <Ionicons name="checkmark" size={20} color={colors.accent.primary} />
            )}
          </TouchableOpacity>
        ))}
      </PickerModal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 16 },
  message: { color: colors.text.secondary, fontSize: 16, textAlign: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  reference: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
  title: { color: colors.text.primary, fontSize: 24, fontWeight: '700', flexShrink: 1 },
  pill: {
    backgroundColor: colors.surfaceElevated,
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  pillText: { color: colors.text.primary, fontSize: 14, fontWeight: '600' },
  content: { paddingHorizontal: 20, paddingBottom: 40 },
  nav: { flexDirection: 'row', justifyContent: 'space-between', marginVertical: 20 },
  navButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 12,
  },
  hidden: { opacity: 0 },
  navText: { color: colors.text.primary, fontSize: 14 },
  credit: { color: colors.text.tertiary, fontSize: 12, lineHeight: 18, marginBottom: 8 },
  link: { color: colors.accent.primary, fontSize: 13, paddingVertical: 6 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 14,
  },
  optionTitle: { color: colors.text.primary, fontSize: 17, fontWeight: '600' },
  optionName: { color: colors.text.secondary, fontSize: 13 },
});
