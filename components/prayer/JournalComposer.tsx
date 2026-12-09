import React from 'react';
import { View, Text, StyleSheet, TextInput, Pressable } from 'react-native';
import { colors } from '@/constants/colors';
import { JOURNAL_MAX_LENGTH, JOURNAL_TAGS } from '@/lib/journal';

interface JournalComposerProps {
  /** The question shown above the field — see journalPromptFor. */
  prompt: string;
  value: string;
  onChangeText: (text: string) => void;
  tags: string[];
  onToggleTag: (tag: string) => void;
  /** Shown once a draft has been parked on the device, so the user can trust it. */
  isDraftSaved: boolean;
}

/**
 * Where the user writes during a prayer.
 *
 * This replaced a centred "Journal mode coming soon..." label, which was the
 * whole of the feature: prayer_sessions.journal_entry has existed since the
 * first migration and no route through the app could put anything in it.
 *
 * Two decisions worth keeping:
 *
 *  - A prompt is always shown. The blank page is why journals go unused, and
 *    the prompt follows the theme of the verse the user has just been reading.
 *  - The field is never autofocused. This screen also appears when an app block
 *    interrupts someone, and throwing up a keyboard over a prayer screen the
 *    moment it opens is the opposite of what the screen is for.
 */
export function JournalComposer({
  prompt,
  value,
  onChangeText,
  tags,
  onToggleTag,
  isDraftSaved,
}: JournalComposerProps) {
  const remaining = JOURNAL_MAX_LENGTH - value.length;

  return (
    <View style={styles.container}>
      <Text style={styles.prompt}>{prompt}</Text>

      <TextInput
        style={styles.input}
        value={value}
        onChangeText={onChangeText}
        multiline
        textAlignVertical="top"
        maxLength={JOURNAL_MAX_LENGTH}
        placeholder="Write as much or as little as you like."
        placeholderTextColor={colors.text.tertiary}
        selectionColor={colors.accent.primary}
        accessibilityLabel="Your reflection"
        accessibilityHint="Saved with this prayer when you finish"
      />

      <View style={styles.tagRow}>
        {JOURNAL_TAGS.map((tag) => {
          const isSelected = tags.includes(tag);
          return (
            <Pressable
              key={tag}
              onPress={() => onToggleTag(tag)}
              style={[styles.tag, isSelected && styles.tagSelected]}
              accessibilityRole="button"
              accessibilityLabel={`Tag this reflection ${tag}`}
              accessibilityState={{ selected: isSelected }}
            >
              <Text style={[styles.tagText, isSelected && styles.tagTextSelected]}>{tag}</Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.footer}>
        <Text style={styles.footerNote}>
          {/*
            Says where the writing goes, because the user is being asked to type
            something personal into a screen that appeared uninvited.
          */}
          {isDraftSaved ? 'Draft kept on this device' : 'Saved with this prayer'}
        </Text>
        {remaining < 400 && <Text style={styles.footerNote}>{remaining} left</Text>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 14,
  },
  prompt: {
    fontSize: 16,
    fontWeight: '600',
    lineHeight: 23,
    color: colors.text.primary,
  },
  input: {
    minHeight: 150,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: 'rgba(0,0,0,0.25)',
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 12,
    fontSize: 16,
    lineHeight: 24,
    color: colors.text.primary,
  },
  tagRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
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
  footer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  footerNote: {
    fontSize: 12,
    color: colors.text.tertiary,
  },
});
