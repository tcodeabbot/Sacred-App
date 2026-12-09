import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { colors } from '@/constants/colors';
import { BibleBook } from '@/lib/bible';
import { PickerModal } from './PickerModal';

interface BookPickerProps {
  visible: boolean;
  books: BibleBook[];
  onClose: () => void;
  onSelect: (chapterId: string) => void;
}

/** Book first, then chapter. */
export function BookPicker({ visible, books, onClose, onSelect }: BookPickerProps) {
  const [openBook, setOpenBook] = useState<string | null>(null);

  const close = () => {
    setOpenBook(null);
    onClose();
  };

  return (
    <PickerModal visible={visible} title="Books" onClose={close}>
      <ScrollView contentContainerStyle={styles.list}>
        {books.map((book) => (
          <View key={book.id}>
            <TouchableOpacity
              style={styles.row}
              onPress={() => setOpenBook(openBook === book.id ? null : book.id)}
              accessibilityRole="button"
              accessibilityState={{ expanded: openBook === book.id }}
            >
              <Text style={styles.book}>{book.name}</Text>
            </TouchableOpacity>
            {openBook === book.id && (
              <View style={styles.grid}>
                {book.chapters.map((chapter) => (
                  <TouchableOpacity
                    key={chapter.id}
                    style={styles.cell}
                    onPress={() => {
                      close();
                      onSelect(chapter.id);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`${book.name} chapter ${chapter.number}`}
                  >
                    <Text style={styles.cellText}>{chapter.number}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </View>
        ))}
      </ScrollView>
    </PickerModal>
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: 20, paddingBottom: 40 },
  row: {
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  book: { color: colors.text.primary, fontSize: 17 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingVertical: 12 },
  cell: {
    width: 48,
    height: 44,
    borderRadius: 10,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cellText: { color: colors.text.primary, fontSize: 15 },
});
