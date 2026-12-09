import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Switch,
  Alert,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { QuickScheduleSheet } from '@/components/home/QuickScheduleSheet';
import { colors } from '@/constants/colors';
import { useAppStore } from '@/store/useAppStore';
import { useAuthStore } from '@/store/useAuthStore';
import { PrayerScheduleItem, UserPrayer } from '@/types';
import { formatClock, parseScheduleTime } from '@/lib/home';
import {
  appendScheduleItem,
  removeScheduleItem,
  replaceScheduleItem,
} from '@/lib/quickSchedule';
import {
  getPrayerSchedule,
  createPrayerScheduleItem,
  updatePrayerScheduleItem,
  deletePrayerScheduleItem,
  getUserPrayers,
} from '@/lib/database';

/** The latest schedule, read at call time so a slow write cannot undo a newer one. */
const currentSchedule = () => useAppStore.getState().settings.prayerSchedule;

export default function PrayerScheduleScreen() {
  const router = useRouter();
  const schedule = useAppStore((state) => state.settings.prayerSchedule);
  const updateSettings = useAppStore((state) => state.updateSettings);
  const user = useAuthStore((state) => state.user);

  const [isLoading, setIsLoading] = useState(Boolean(user?.id));
  const [prayers, setPrayers] = useState<UserPrayer[]>([]);
  // null: the sheet is closed. 'new': adding. Otherwise the one being edited.
  const [sheet, setSheet] = useState<PrayerScheduleItem | 'new' | null>(null);

  useEffect(() => {
    if (!user?.id) return;

    Promise.all([getPrayerSchedule(user.id), getUserPrayers(user.id)])
      .then(([stored, written]) => {
        setPrayers(written);
        return updateSettings({ prayerSchedule: stored });
      })
      // The schedule already on this phone stays on screen.
      .catch((error) => console.error('Error fetching the prayer schedule:', error))
      .finally(() => setIsLoading(false));
  }, [user?.id, updateSettings]);

  const sorted = useMemo(
    () => [...schedule].sort((a, b) => a.time.localeCompare(b.time)),
    [schedule]
  );

  const editing = sheet === 'new' ? null : sheet;

  const toggle = async (item: PrayerScheduleItem) => {
    const next = { ...item, enabled: !item.enabled };
    await updateSettings({
      prayerSchedule: replaceScheduleItem(currentSchedule(), item.id, next),
    });

    if (!user?.id) return;

    try {
      await updatePrayerScheduleItem(item.id, { enabled: next.enabled });
    } catch (error) {
      console.error('Error switching a prayer time:', error);
      await updateSettings({
        prayerSchedule: replaceScheduleItem(currentSchedule(), item.id, item),
      });
      Alert.alert('Not saved', 'Check your connection and try again.');
    }
  };

  /** Resolves to a sentence for the sheet to show, or null once stored. */
  const save = async (item: PrayerScheduleItem): Promise<string | null> => {
    const { id, ...fields } = item;

    try {
      if (editing) {
        if (user?.id) {
          // An empty string is what clears a previously chosen prayer.
          await updatePrayerScheduleItem(id, {
            ...fields,
            selectedPrayerId: item.selectedPrayerId ?? '',
          });
        }
        await updateSettings({
          prayerSchedule: replaceScheduleItem(currentSchedule(), id, item),
        });
        return null;
      }

      let stored = item;
      if (user?.id) {
        stored = await createPrayerScheduleItem(user.id, fields);
        // Creating a row does not store the chosen prayer; updating one does.
        if (item.selectedPrayerId) {
          stored = await updatePrayerScheduleItem(stored.id, {
            selectedPrayerId: item.selectedPrayerId,
          });
        }
      }
      await updateSettings({ prayerSchedule: appendScheduleItem(currentSchedule(), stored) });
      return null;
    } catch (error) {
      console.error('Error saving a prayer time:', error);
      return 'Could not save this prayer time. Check your connection and try again.';
    }
  };

  const remove = async (item: PrayerScheduleItem) => {
    try {
      if (user?.id) await deletePrayerScheduleItem(item.id);
      await updateSettings({ prayerSchedule: removeScheduleItem(currentSchedule(), item.id) });
      setSheet(null);
    } catch (error) {
      console.error('Error deleting a prayer time:', error);
      Alert.alert('Not deleted', 'Check your connection and try again.');
    }
  };

  const confirmRemove = (item: PrayerScheduleItem) => {
    Alert.alert('Delete prayer time?', `${item.name} will no longer pause your apps.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void remove(item) },
    ]);
  };

  return (
    <SafeAreaView
      style={styles.container}
      // An iOS modal already sits below the status bar.
      edges={Platform.OS === 'ios' ? ['bottom', 'left', 'right'] : undefined}
    >
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Text style={styles.title}>Prayer times</Text>
          <Text style={styles.subtitle}>Sacred pauses your apps every day at these times.</Text>
        </View>
        <TouchableOpacity
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Close prayer times"
          style={styles.closeButton}
          hitSlop={10}
        >
          <Text style={styles.closeLabel}>Done</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.list}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
      >
        {sorted.map((item) => {
          const minutes = parseScheduleTime(item.time);
          const clock = minutes === null ? item.time : formatClock(minutes);
          const reading = prayers.find((prayer) => prayer.id === item.selectedPrayerId);

          return (
            <View key={item.id} style={styles.card}>
              <TouchableOpacity
                onPress={() => setSheet(item)}
                accessibilityRole="button"
                accessibilityLabel={`Edit ${item.name}, ${clock}`}
                style={[styles.cardBody, !item.enabled && styles.cardBodyOff]}
              >
                <Text style={styles.time}>{clock}</Text>
                <Text style={styles.detail} numberOfLines={1}>
                  {item.name} · {item.duration} min
                </Text>
                {reading ? (
                  <Text style={styles.reading} numberOfLines={1}>
                    {reading.title}
                  </Text>
                ) : null}
              </TouchableOpacity>
              <Switch
                value={item.enabled}
                onValueChange={() => void toggle(item)}
                accessibilityLabel={`${item.name} on`}
                trackColor={{ false: colors.border, true: colors.accent.primary }}
                thumbColor="#FFFFFF"
              />
            </View>
          );
        })}

        {sorted.length === 0 ? (
          isLoading ? (
            <ActivityIndicator color={colors.accent.primary} style={styles.empty} />
          ) : (
            <Text style={[styles.subtitle, styles.empty]}>
              No prayer times yet. Add one to begin.
            </Text>
          )
        ) : null}
      </ScrollView>

      <View style={styles.footer}>
        <TouchableOpacity
          onPress={() => setSheet('new')}
          accessibilityRole="button"
          accessibilityLabel="Add prayer time"
          style={styles.addButton}
        >
          <Text style={styles.addLabel}>Add prayer time</Text>
        </TouchableOpacity>
      </View>

      <QuickScheduleSheet
        isVisible={sheet !== null}
        editing={editing}
        schedule={schedule}
        prayers={prayers}
        onSave={save}
        onDelete={confirmRemove}
        onClose={() => setSheet(null)}
      />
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
    alignItems: 'flex-start',
    paddingHorizontal: 24,
    paddingTop: 24,
    paddingBottom: 20,
  },
  headerText: {
    flex: 1,
    paddingRight: 12,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    color: colors.text.primary,
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 14,
    color: colors.text.secondary,
    lineHeight: 20,
  },
  closeButton: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  closeLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text.secondary,
  },
  list: {
    flex: 1,
  },
  listContent: {
    paddingHorizontal: 24,
    paddingBottom: 16,
    gap: 10,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingRight: 20,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  cardBody: {
    flex: 1,
    paddingVertical: 16,
    paddingLeft: 16,
  },
  cardBodyOff: {
    opacity: 0.45,
  },
  time: {
    fontSize: 26,
    fontWeight: '700',
    color: colors.text.primary,
    marginBottom: 2,
  },
  detail: {
    fontSize: 14,
    color: colors.text.secondary,
  },
  reading: {
    fontSize: 13,
    color: colors.accent.primary,
    marginTop: 4,
  },
  empty: {
    textAlign: 'center',
    marginTop: 48,
  },
  footer: {
    paddingHorizontal: 24,
    paddingTop: 8,
    paddingBottom: 12,
  },
  addButton: {
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: 'center',
    backgroundColor: colors.accent.primary,
  },
  addLabel: {
    fontSize: 16,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
