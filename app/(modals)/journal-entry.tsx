import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  TextInput,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { colors } from '@/constants/colors';
import { JournalEntry } from '@/types';
import { deleteJournalEntry, getJournalEntry, updateJournalEntry } from '@/lib/database';
import { JOURNAL_MAX_LENGTH, JOURNAL_TAGS, formatEntryDate } from '@/lib/journal';

/**
 * One reflection, with the prayer it came from.
 *
 * Editable, because a prayer written in two minutes while being interrupted is
 * a first draft, and a journal nobody can correct is one people stop adding to.
 */
export default function JournalEntryScreen() {
  const router = useRouter();
  const { sessionId } = useLocalSearchParams<{ sessionId?: string }>();

  const [entry, setEntry] = useState<JournalEntry | null>(null);
  const [text, setText] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isEditing, setIsEditing] = useState(false);

  useEffect(() => {
    if (!sessionId) {
      setIsLoading(false);
      return;
    }

    let active = true;

    getJournalEntry(sessionId)
      .then((found) => {
        if (!active) return;
        setEntry(found);
        setText(found?.text ?? '');
        setTags(found?.tags ?? []);
      })
      .catch((error) => {
        console.warn('Could not read this reflection:', error);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [sessionId]);

  const isDirty = entry !== null && (text.trim() !== entry.text || !sameTags(tags, entry.tags));

  const handleSave = async () => {
    if (!sessionId || !entry) return;

    // An edit that empties the entry is a deletion, and it deserves the same
    // question rather than silently discarding what was there.
    if (text.trim().length === 0) {
      confirmDelete();
      return;
    }

    setIsSaving(true);
    try {
      await updateJournalEntry(sessionId, { text, tags });
      setEntry({ ...entry, text: text.trim(), tags });
      setIsEditing(false);
    } catch (error) {
      console.warn('Could not save this reflection:', error);
      Alert.alert('Not saved', 'Your edit could not be saved just now. It is still on screen.');
    } finally {
      setIsSaving(false);
    }
  };

  const confirmDelete = () => {
    Alert.alert(
      'Delete this reflection?',
      // Said explicitly: deleting words should not quietly cost someone a day
      // of their streak, and it does not.
      'The words are removed. The prayer itself, and your streak, are kept.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            if (!sessionId) return;
            try {
              await deleteJournalEntry(sessionId);
              router.back();
            } catch (error) {
              console.warn('Could not delete this reflection:', error);
              Alert.alert('Not deleted', 'This reflection could not be deleted just now.');
            }
          },
        },
      ]
    );
  };

  const handleClose = () => {
    if (!isDirty) {
      router.back();
      return;
    }

    Alert.alert('Discard your changes?', 'This edit has not been saved.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => router.back() },
    ]);
  };

  const toggleTag = (tag: string) => {
    setTags((current) =>
      current.includes(tag) ? current.filter((value) => value !== tag) : [...current, tag]
    );
  };

  const minutes = entry ? Math.max(1, Math.round(entry.duration / 60)) : 0;

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.header}>
          <Pressable
            onPress={handleClose}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel="Close this reflection"
          >
            <Ionicons name="close" size={26} color={colors.text.primary} />
          </Pressable>
          <Text style={styles.headerTitle}>Reflection</Text>

          {entry && !isEditing && (
            <Pressable
              onPress={() => setIsEditing(true)}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel="Edit this reflection"
            >
              <Ionicons name="create-outline" size={22} color={colors.text.secondary} />
            </Pressable>
          )}

          {entry && isEditing && (
            <Pressable
              onPress={handleSave}
              disabled={isSaving}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel="Save this reflection"
            >
              {isSaving ? (
                <ActivityIndicator color={colors.accent.primary} />
              ) : (
                <Text style={styles.save}>Save</Text>
              )}
            </Pressable>
          )}

          {!entry && <View style={styles.headerSpacer} />}
        </View>

        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {isLoading && <ActivityIndicator color={colors.accent.primary} style={styles.loader} />}

          {!isLoading && !entry && (
            <Text style={styles.notice}>This reflection could not be found.</Text>
          )}

          {entry && (
            <>
              <Text style={styles.date}>{formatEntryDate(entry.startedAt)}</Text>
              <Text style={styles.meta}>
                {minutes} min{minutes === 1 ? '' : 's'} in prayer
                {entry.triggeredBy ? ` · ${entry.triggeredBy}` : ''}
              </Text>

              {isEditing ? (
                <>
                  <TextInput
                    style={styles.input}
                    value={text}
                    onChangeText={setText}
                    multiline
                    textAlignVertical="top"
                    maxLength={JOURNAL_MAX_LENGTH}
                    selectionColor={colors.accent.primary}
                    accessibilityLabel="Your reflection"
                  />

                  <View style={styles.tagRow}>
                    {JOURNAL_TAGS.map((tag) => {
                      const isSelected = tags.includes(tag);
                      return (
                        <Pressable
                          key={tag}
                          onPress={() => toggleTag(tag)}
                          style={[styles.tag, isSelected && styles.tagSelected]}
                          accessibilityRole="button"
                          accessibilityLabel={`Tag this reflection ${tag}`}
                          accessibilityState={{ selected: isSelected }}
                        >
                          <Text style={[styles.tagText, isSelected && styles.tagTextSelected]}>
                            {tag}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </>
              ) : (
                <>
                  <Text style={styles.body}>{entry.text}</Text>

                  {entry.tags.length > 0 && (
                    <View style={styles.tagRow}>
                      {entry.tags.map((tag) => (
                        <View key={tag} style={styles.tag}>
                          <Text style={styles.tagText}>{tag}</Text>
                        </View>
                      ))}
                    </View>
                  )}
                </>
              )}

              <Pressable
                style={styles.delete}
                onPress={confirmDelete}
                accessibilityRole="button"
                accessibilityLabel="Delete this reflection"
              >
                <Ionicons name="trash-outline" size={18} color={colors.accent.destructive} />
                <Text style={styles.deleteText}>Delete reflection</Text>
              </Pressable>
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/** Tag order is not meaningful, so two lists with the same tags are the same. */
function sameTags(a: string[], b: string[]): boolean {
  return a.length === b.length && [...a].sort().join() === [...b].sort().join();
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
  save: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.accent.primary,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingBottom: 48,
  },
  loader: {
    marginTop: 40,
  },
  notice: {
    fontSize: 14,
    color: colors.text.tertiary,
    textAlign: 'center',
    marginTop: 32,
  },
  date: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text.primary,
  },
  meta: {
    fontSize: 13,
    color: colors.text.tertiary,
    marginTop: 4,
    marginBottom: 20,
  },
  body: {
    fontSize: 17,
    lineHeight: 27,
    color: colors.text.primary,
  },
  input: {
    minHeight: 220,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 12,
    fontSize: 17,
    lineHeight: 27,
    color: colors.text.primary,
  },
  tagRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 20,
  },
  tag: {
    height: 32,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tagSelected: {
    backgroundColor: colors.accent.primary,
    borderColor: 'transparent',
  },
  tagText: {
    fontSize: 13,
    fontWeight: '500',
    color: colors.text.secondary,
  },
  tagTextSelected: {
    color: '#FFFFFF',
  },
  delete: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 40,
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  deleteText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.accent.destructive,
  },
});
