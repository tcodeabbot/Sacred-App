import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  Platform,
  ScrollView,
  Dimensions,
  Switch,
} from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { colors } from '@/constants/colors';
import { PrayerScheduleItem, UserPrayer } from '@/types';
import { formatClock, parseScheduleTime } from '@/lib/home';
import {
  QUICK_PRAYER_NAMES,
  QUICK_SCHEDULE_DURATIONS,
  buildQuickScheduleItem,
  defaultQuickScheduleDuration,
  nextQuarterHour,
  toScheduleTime,
} from '@/lib/quickSchedule';

const SNAP_POINT = 0.9;
/** BottomSheet is a full screen tall and slid down, so the scroll area has to
 * stop at the visible part: its height, less the grab handle. */
const VISIBLE_HEIGHT = Dimensions.get('window').height * SNAP_POINT - 24;

interface QuickScheduleSheetProps {
  isVisible: boolean;
  /** Everything already scheduled, so a clash can be caught before the write. */
  schedule: PrayerScheduleItem[];
  /**
   * Stores the prayer time. Resolves to a sentence to show when it could not
   * be stored, or null when it was.
   *
   * A promise rather than a fire-and-forget callback on purpose: the sheet has
   * to be able to stay open and say what went wrong. The sheet this replaces
   * closed unconditionally, which is how a prayer its save handler silently
   * dropped looked exactly like one that had been saved.
   */
  onSave: (item: PrayerScheduleItem) => Promise<string | null>;
  onClose: () => void;
  /** The prayer time being changed. Absent when adding a new one. */
  editing?: PrayerScheduleItem | null;
  /** Offers a written prayer to read during this time. */
  prayers?: UserPrayer[];
  /** Asks to remove the prayer time being edited. */
  onDelete?: (item: PrayerScheduleItem) => void;
}

export function QuickScheduleSheet({
  isVisible,
  schedule,
  onSave,
  onClose,
  editing,
  prayers,
  onDelete,
}: QuickScheduleSheetProps) {
  const [name, setName] = useState('');
  const [time, setTime] = useState(() => nextQuarterHour(new Date()));
  const [duration, setDuration] = useState(() => defaultQuickScheduleDuration(schedule));
  // Undefined means on, for rows written before the column existed.
  const [reminderEnabled, setReminderEnabled] = useState(() => editing?.reminderEnabled !== false);
  const [prayerId, setPrayerId] = useState<string | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  // iOS shows the spinner inline; Android's picker is a dialog the user opens.
  const [isPickerOpen, setIsPickerOpen] = useState(Platform.OS === 'ios');

  // Each opening starts fresh: a stale draft from last time, or an error about
  // a clash the user has since deleted, would both be nonsense on arrival.
  useEffect(() => {
    if (!isVisible) return;

    setName(editing?.name ?? '');
    setTime(editing ? dateAt(editing.time) : nextQuarterHour(new Date()));
    setDuration(editing?.duration ?? defaultQuickScheduleDuration(schedule));
    setReminderEnabled(editing?.reminderEnabled !== false);
    setPrayerId(editing?.selectedPrayerId);
    setError(null);
    setIsSaving(false);
    setIsPickerOpen(Platform.OS === 'ios');
    // Only the opening matters; re-running this on every schedule change would
    // wipe what the user is typing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isVisible]);

  const scheduleTime = toScheduleTime(time);
  const minutes = parseScheduleTime(scheduleTime);

  // A stored length the chips do not offer still has to show as chosen.
  const durations: number[] = [...QUICK_SCHEDULE_DURATIONS];
  if (editing && !durations.includes(editing.duration)) {
    durations.push(editing.duration);
    durations.sort((a, b) => a - b);
  }

  const handleTimeChange = (_event: unknown, picked?: Date) => {
    if (Platform.OS === 'android') {
      setIsPickerOpen(false);
    }
    if (picked) {
      setTime(picked);
      // The old value is what the complaint was about; keep nothing stale.
      setError(null);
    }
  };

  const handleSave = async () => {
    if (isSaving) return;

    // A prayer time being edited does not clash with itself.
    const result = buildQuickScheduleItem(
      { name, time: scheduleTime, duration },
      schedule.filter((entry) => entry.id !== editing?.id)
    );
    if (!result.ok) {
      setError(result.error);
      return;
    }

    setError(null);
    setIsSaving(true);
    const failure = await onSave({
      ...result.item,
      reminderEnabled,
      ...(editing ? { id: editing.id, enabled: editing.enabled } : null),
      ...(prayerId ? { selectedPrayerId: prayerId } : null),
    });
    setIsSaving(false);

    if (failure) {
      // Stay open so the user can retry without typing it all again.
      setError(failure);
      return;
    }

    onClose();
  };

  return (
    <BottomSheet isVisible={isVisible} onClose={onClose} snapPoint={SNAP_POINT}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >
        <View style={styles.header}>
          <View style={styles.headerText}>
            <Text style={styles.title}>{editing ? 'Edit prayer time' : 'New prayer time'}</Text>
            <Text style={styles.subtitle}>
              Sacred pauses your apps every day at this time.
            </Text>
          </View>

          <TouchableOpacity
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel={editing ? 'Close without saving' : 'Close without scheduling'}
            style={styles.closeButton}
            hitSlop={10}
          >
            <Text style={styles.closeLabel}>Cancel</Text>
          </TouchableOpacity>
        </View>

        <Text style={styles.sectionLabel}>Time</Text>
        <TouchableOpacity
          onPress={() => Platform.OS === 'android' && setIsPickerOpen(true)}
          accessibilityRole={Platform.OS === 'android' ? 'button' : 'text'}
          accessibilityLabel={`Prayer time, ${minutes === null ? scheduleTime : formatClock(minutes)}`}
          style={styles.timeValue}
          disabled={Platform.OS !== 'android'}
        >
          <Text style={styles.timeValueLabel}>
            {minutes === null ? scheduleTime : formatClock(minutes)}
          </Text>
        </TouchableOpacity>

        {isPickerOpen && (
          <DateTimePicker
            testID="quick-schedule-time-picker"
            accessibilityLabel="Pick the prayer time"
            value={time}
            mode="time"
            display={Platform.OS === 'ios' ? 'spinner' : 'default'}
            onChange={handleTimeChange}
            textColor={colors.text.primary}
            style={styles.timePicker}
          />
        )}

        <Text style={styles.sectionLabel}>Name</Text>
        <TextInput
          value={name}
          onChangeText={(next) => {
            setName(next);
            setError(null);
          }}
          placeholder="What is this prayer called?"
          placeholderTextColor={colors.text.tertiary}
          accessibilityLabel="Prayer name"
          style={styles.nameInput}
          returnKeyType="done"
        />

        <View style={styles.chipRow}>
          {QUICK_PRAYER_NAMES.map((preset) => {
            const selected = name === preset;

            return (
              <TouchableOpacity
                key={preset}
                onPress={() => {
                  setName(preset);
                  setError(null);
                }}
                accessibilityRole="button"
                accessibilityLabel={`Name it ${preset}`}
                accessibilityState={{ selected }}
                style={[styles.chip, selected && styles.chipSelected]}
              >
                <Text style={[styles.chipLabel, selected && styles.chipLabelSelected]}>
                  {preset.replace(' Prayer', '')}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <Text style={styles.sectionLabel}>Length</Text>
        <View style={styles.chipRow}>
          {durations.map((option) => {
            const selected = duration === option;

            return (
              <TouchableOpacity
                key={option}
                onPress={() => setDuration(option)}
                accessibilityRole="button"
                accessibilityLabel={`${option} minutes`}
                accessibilityState={{ selected }}
                style={[styles.chip, selected && styles.chipSelected]}
              >
                <Text style={[styles.chipLabel, selected && styles.chipLabelSelected]}>
                  {option}m
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {prayers && prayers.length > 0 ? (
          <>
            <Text style={styles.sectionLabel}>Prayer to read</Text>
            <View style={styles.chipRow}>
              {[{ id: undefined, title: 'None' }, ...prayers].map((option) => {
                const selected = prayerId === option.id;

                return (
                  <TouchableOpacity
                    key={option.id ?? 'none'}
                    onPress={() => setPrayerId(option.id)}
                    accessibilityRole="button"
                    accessibilityLabel={`Read ${option.title}`}
                    accessibilityState={{ selected }}
                    style={[styles.chip, selected && styles.chipSelected]}
                  >
                    <Text
                      style={[styles.chipLabel, selected && styles.chipLabelSelected]}
                      numberOfLines={1}
                    >
                      {option.title}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </>
        ) : null}

        {/*
          Silencing one prayer time.
          Deliberately not the card's `enabled` switch: that one also drives app
          blocking, so using it to stop the 7am notification would stop the 7am
          block as well. This leaves the apps paused and only stops the
          notification — which is the whole reason for a second flag.
        */}
        <Text style={styles.sectionLabel}>Reminder</Text>
        <View style={styles.reminderRow}>
          <Text style={styles.reminderText}>
            {reminderEnabled
              ? 'Notify me at this time'
              : 'Silent — still pauses your apps'}
          </Text>
          <Switch
            value={reminderEnabled}
            onValueChange={setReminderEnabled}
            accessibilityLabel="Reminder for this prayer time"
            trackColor={{ false: colors.border, true: colors.accent.primary }}
            thumbColor="#FFFFFF"
          />
        </View>

        {error ? (
          <Text style={styles.error} accessibilityRole="alert">
            {error}
          </Text>
        ) : null}

        <TouchableOpacity
          onPress={handleSave}
          accessibilityRole="button"
          accessibilityLabel={editing ? 'Save this prayer time' : 'Add this prayer time'}
          accessibilityState={{ disabled: isSaving, busy: isSaving }}
          style={[styles.saveButton, isSaving && styles.saveButtonSaving]}
        >
          <Text style={styles.saveLabel}>
            {isSaving ? 'Saving…' : editing ? 'Save changes' : 'Add prayer time'}
          </Text>
        </TouchableOpacity>

        {editing && onDelete ? (
          <TouchableOpacity
            onPress={() => onDelete(editing)}
            accessibilityRole="button"
            accessibilityLabel="Delete this prayer time"
            style={styles.deleteButton}
          >
            <Text style={styles.deleteLabel}>Delete prayer time</Text>
          </TouchableOpacity>
        ) : null}
      </ScrollView>
    </BottomSheet>
  );
}

/** Today at an "HH:mm" time, for the picker. */
function dateAt(time: string): Date {
  const minutes = parseScheduleTime(time) ?? 0;
  const date = new Date();
  date.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
  return date;
}

const styles = StyleSheet.create({
  scroll: {
    flexGrow: 0,
    height: VISIBLE_HEIGHT,
  },
  deleteButton: {
    paddingVertical: 15,
    alignItems: 'center',
    marginTop: 4,
  },
  deleteLabel: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.accent.destructive,
  },
  container: {
    paddingTop: 4,
    paddingBottom: 40,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 20,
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
  sectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    color: colors.text.tertiary,
    marginBottom: 10,
  },
  timeValue: {
    alignSelf: 'flex-start',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  timeValueLabel: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.text.primary,
  },
  timePicker: {
    alignSelf: 'stretch',
  },
  nameInput: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: colors.text.primary,
    marginBottom: 10,
  },
  reminderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 4,
  },
  reminderText: {
    flex: 1,
    fontSize: 14,
    color: colors.text.secondary,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 20,
  },
  chip: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipSelected: {
    borderColor: colors.accent.primary,
    backgroundColor: colors.accent.primaryLight,
  },
  chipLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text.secondary,
  },
  chipLabelSelected: {
    color: colors.accent.primary,
  },
  error: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.accent.destructive,
    marginBottom: 14,
    lineHeight: 20,
  },
  saveButton: {
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: 'center',
    backgroundColor: colors.accent.primary,
  },
  saveButtonSaving: {
    opacity: 0.6,
  },
  saveLabel: {
    fontSize: 16,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
