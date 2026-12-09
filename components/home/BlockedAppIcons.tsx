import React, { useMemo, useRef } from 'react';
import {
  Platform,
  StyleProp,
  UIManager,
  View,
  ViewStyle,
  requireNativeComponent,
} from 'react-native';
import { BlockedAppSelection } from '@/types';

interface NativeProps {
  revision: number;
  style?: StyleProp<ViewStyle>;
}

const NAME = 'BlockedAppIconsView';

// Absent on Android, in Expo Go and in builds older than the view.
const NativeIcons =
  Platform.OS === 'ios' && UIManager.getViewManagerConfig?.(NAME)
    ? requireNativeComponent<NativeProps>(NAME)
    : null;

/**
 * The real icons of the paused apps, categories and sites, drawn by iOS.
 *
 * `selection` only carries counts, so the native view reads the choice itself;
 * a new object here is the signal to read it again, since one app can be
 * swapped for another without any count changing.
 */
export function BlockedAppIcons({ selection }: { selection: BlockedAppSelection }) {
  const revision = useRef(0);
  const current = useMemo(() => ++revision.current, [selection]);

  if (!NativeIcons) return null;

  return (
    // Touches belong to the card around it.
    <View pointerEvents="none">
      <NativeIcons revision={current} style={{ height: 40, marginBottom: 16 }} />
    </View>
  );
}
