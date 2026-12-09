import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors } from '@/constants/colors';
import { BibleBlock } from '@/lib/bible';

export function ChapterText({ blocks }: { blocks: BibleBlock[] }) {
  return (
    <View>
      {blocks.map((block, index) => (
        <Text
          key={index}
          accessibilityRole={block.kind === 'heading' ? 'header' : undefined}
          style={[
            styles.text,
            block.kind === 'heading' && styles.heading,
            block.kind === 'subtitle' && styles.subtitle,
            block.kind === 'poetry' && { paddingLeft: block.indent * 18, marginBottom: 2 },
          ]}
        >
          {block.spans.map((span, i) =>
            span.verse ? (
              <Text key={i} style={styles.verseNumber}>
                {`${span.verse} `}
              </Text>
            ) : (
              span.text
            )
          )}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  text: { color: colors.text.primary, fontSize: 18, lineHeight: 29, marginBottom: 14 },
  heading: { fontSize: 16, fontWeight: '700', marginTop: 10, marginBottom: 8 },
  subtitle: { color: colors.text.secondary, fontStyle: 'italic', fontSize: 15 },
  verseNumber: { color: colors.accent.primary, fontSize: 12, fontWeight: '700' },
});
