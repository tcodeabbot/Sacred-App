import { Stack } from 'expo-router';
import { colors } from '@/constants/colors';

export default function ModalsLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: 'transparent' },
        animation: 'fade',
      }}
    >
      <Stack.Screen name="intercept" />
      <Stack.Screen name="active-prayer" />
      <Stack.Screen name="prayer-complete" />
      {/*
        No "upgrade" screen: the premium paywall cannot take money yet, so the
        route redirects away instead of presenting. See the note at the top of
        app/(modals)/upgrade.tsx for what has to be built before it returns.
      */}
      <Stack.Screen name="prayer-schedule" />
      <Stack.Screen name="prayer-detail" />
      <Stack.Screen name="collection-detail" />
      {/*
        Scripture and the journal. "scripture" is where the verse of the day
        leads from Home: the full verse, the library behind it and saved verses.
        "journal" lists everything the user has written in prayer and
        "journal-entry" is one reflection, editable.
      */}
      <Stack.Screen name="scripture" />
      <Stack.Screen name="journal" />
      <Stack.Screen name="journal-entry" />
      {/*
        The three screens Settings opens for information rather than for
        changing something: the privacy policy, the FAQ and About. Each one is
        self-contained, reads with nobody signed in, and dismisses itself.
      */}
      <Stack.Screen name="privacy" />
      <Stack.Screen name="help" />
      <Stack.Screen name="about" />
      <Stack.Screen name="bible-copyright" />
    </Stack>
  );
}
