import React, { useEffect, useState } from 'react';
import { Linking, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { colors } from '@/constants/colors';
import { InfoScreen } from '@/components/settings/InfoScreen';
import { BibleTranslation, PUBLISHER_LINKS, stripMarkup } from '@/lib/bible';
import { getBibleTranslations } from '@/services/bibleApi';

/** The full copyright page the translations' terms ask for. */
export default function BibleCopyrightScreen() {
  const [translations, setTranslations] = useState<BibleTranslation[]>([]);

  useEffect(() => {
    getBibleTranslations()
      .then(setTranslations)
      .catch(() => {});
  }, []);

  return (
    <InfoScreen title="Bible Copyright">
      {translations.map((t) => (
        <View key={t.id} style={styles.section}>
          <Text style={styles.heading} accessibilityRole="header">
            {t.name} ({t.abbreviation})
          </Text>
          <Text style={styles.body}>{stripMarkup(t.copyright ?? '')}</Text>
          {t.info ? <Text style={styles.body}>{stripMarkup(t.info)}</Text> : null}
          {PUBLISHER_LINKS[t.abbreviation] ? (
            <TouchableOpacity
              onPress={() => Linking.openURL(PUBLISHER_LINKS[t.abbreviation])}
              accessibilityRole="link"
            >
              <Text style={styles.link}>{PUBLISHER_LINKS[t.abbreviation]}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ))}
      <TouchableOpacity
        onPress={() => Linking.openURL('https://api.bible')}
        accessibilityRole="link"
      >
        <Text style={styles.link}>Scripture provided by API.Bible</Text>
      </TouchableOpacity>
    </InfoScreen>
  );
}

const styles = StyleSheet.create({
  section: { marginBottom: 24 },
  heading: { color: colors.text.primary, fontSize: 16, fontWeight: '600', marginBottom: 8 },
  body: { color: colors.text.secondary, fontSize: 14, lineHeight: 21, marginBottom: 8 },
  link: { color: colors.accent.primary, fontSize: 14, paddingVertical: 6 },
});
