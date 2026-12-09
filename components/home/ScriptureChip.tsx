import React, { useState } from 'react';
import { View, Text, StyleSheet, Pressable, LayoutAnimation, Platform, UIManager } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '@/constants/colors';
import { Scripture } from '@/types';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

interface ScriptureChipProps {
  scripture: Scripture;
  /**
   * Opens the scripture screen.
   *
   * The chip used to be a dead end: it expanded to show the reflection and
   * there was nowhere further to go, so the verse could not be read in full,
   * kept, written about, or compared with any of the others.
   */
  onOpen?: () => void;
}

/** Today's verse, collapsed to the line itself and expandable for the reflection. */
export function ScriptureChip({ scripture, onOpen }: ScriptureChipProps) {
  const [expanded, setExpanded] = useState(false);

  const toggle = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setExpanded((value) => !value);
  };

  return (
    <Pressable
      onPress={toggle}
      accessibilityRole="button"
      accessibilityState={{ expanded }}
      accessibilityLabel={`Verse of the day. ${scripture.text} ${scripture.reference}`}
      accessibilityHint={expanded ? 'Collapses the reflection' : 'Expands the reflection'}
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
    >
      <View style={styles.header}>
        <Ionicons name="book-outline" size={14} color={colors.accent.primary} />
        <Text style={styles.headerLabel}>VERSE OF THE DAY</Text>
        <Ionicons
          name={expanded ? 'chevron-up' : 'chevron-down'}
          size={16}
          color={colors.text.tertiary}
        />
      </View>

      <Text style={styles.verse}>&ldquo;{scripture.text}&rdquo;</Text>
      <Text style={styles.reference}>{scripture.reference}</Text>

      {expanded && (
        <View style={styles.reflection}>
          {scripture.whyToday && (
            <>
              <Text style={styles.reflectionLabel}>WHY TODAY</Text>
              <Text style={styles.reflectionText}>{scripture.whyToday}</Text>
            </>
          )}

          {onOpen && (
            <Pressable
              onPress={onOpen}
              style={styles.openRow}
              accessibilityRole="button"
              accessibilityLabel="Open scripture: save this verse, write about it, or browse the library"
            >
              <Text style={styles.openText}>Save, write or browse verses</Text>
              <Ionicons name="chevron-forward" size={15} color={colors.accent.primary} />
            </Pressable>
          )}
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 20,
    marginBottom: 16,
  },
  cardPressed: {
    backgroundColor: colors.surfaceElevated,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 12,
  },
  headerLabel: {
    flex: 1,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: colors.text.secondary,
  },
  verse: {
    fontSize: 17,
    lineHeight: 26,
    color: colors.text.primary,
    fontWeight: '500',
    marginBottom: 8,
  },
  reference: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.accent.primary,
  },
  reflection: {
    marginTop: 16,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
  },
  reflectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: colors.text.tertiary,
    marginBottom: 6,
  },
  reflectionText: {
    fontSize: 14,
    lineHeight: 21,
    color: colors.text.secondary,
  },
  openRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 14,
  },
  openText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.accent.primary,
  },
});
