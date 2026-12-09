import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '@/constants/colors';
import { ProtectionSummary } from '@/lib/home';
import { BlockedAppSelection } from '@/types';
import { BlockedAppIcons } from './BlockedAppIcons';

interface ProtectionCardProps {
  summary: ProtectionSummary;
  selection: BlockedAppSelection;
  /** The prayer whose window is blocking apps right now, if one is. */
  pausedFor: string | null;
  /** Opens the app-selection flow in Settings. */
  onPress: () => void;
}

/**
 * What the blocking engine did today.
 *
 * iOS only tells the app how many things were picked; the icons are drawn by
 * the system, in BlockedAppIcons.
 */
export function ProtectionCard({ summary, selection, pausedFor, onPress }: ProtectionCardProps) {
  const isActive = summary.pausedCount > 0;
  const heading = !isActive
    ? 'PROTECTION OFF'
    : pausedFor
      ? `PAUSED NOW · ${pausedFor.toUpperCase()}`
      : 'PROTECTION ACTIVE';

  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityLabel={
        isActive
          ? `${pausedFor ? `Apps paused now for ${pausedFor}` : 'Protection active'}. ${summary.pausedCount} apps paused, ${summary.interruptsToday} interrupts today, ${summary.minutesToday} minutes in prayer.`
          : 'Protection off. Choose apps to pause.'
      }
      style={styles.card}
    >
      <View style={styles.header}>
        <View style={[styles.statusDot, isActive ? styles.statusOn : styles.statusOff]} />
        <Text style={styles.headerLabel} numberOfLines={1}>
          {heading}
        </Text>
        <Ionicons
          name="chevron-forward"
          size={16}
          color={colors.text.tertiary}
          style={styles.chevron}
        />
      </View>

      {isActive ? <BlockedAppIcons selection={selection} /> : null}

      {isActive ? (
        <View style={styles.stats}>
          <Stat value={String(summary.pausedCount)} label={summary.pausedCount === 1 ? 'app paused' : 'apps paused'} />
          <View style={styles.statDivider} />
          <Stat
            value={String(summary.interruptsToday)}
            label={summary.interruptsToday === 1 ? 'interrupt today' : 'interrupts today'}
          />
          <View style={styles.statDivider} />
          <Stat value={`${summary.minutesToday}m`} label="in prayer today" />
        </View>
      ) : (
        <Text style={styles.emptyText}>
          Choose the apps that should pause for prayer.
        </Text>
      )}
    </TouchableOpacity>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 16,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statusOn: {
    backgroundColor: colors.accent.success,
  },
  statusOff: {
    backgroundColor: colors.text.tertiary,
  },
  headerLabel: {
    flex: 1,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: colors.text.secondary,
  },
  chevron: {
    marginLeft: 'auto',
  },
  stats: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  stat: {
    flex: 1,
  },
  statValue: {
    fontSize: 22,
    fontWeight: '700',
    color: colors.text.primary,
    marginBottom: 2,
  },
  statLabel: {
    fontSize: 12,
    color: colors.text.tertiary,
    lineHeight: 16,
  },
  statDivider: {
    width: 1,
    height: 36,
    backgroundColor: colors.borderSubtle,
    marginHorizontal: 14,
  },
  emptyText: {
    fontSize: 14,
    color: colors.text.secondary,
    lineHeight: 20,
  },
});
