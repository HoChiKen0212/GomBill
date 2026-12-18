import { Reveal } from './Motion';
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, space } from './theme';

export function Screen({ children, scroll = true }: { children: ReactNode; scroll?: boolean }) {
  const body = (
    <Reveal from="zoom" style={styles.body}>
      {children}
    </Reveal>
  );
  return (
    <SafeAreaView style={styles.root} edges={['bottom']}>
      {scroll ? (
        <ScrollView
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          contentContainerStyle={styles.scroll}
        >
          {body}
        </ScrollView>
      ) : (
        body
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  scroll: { flexGrow: 1 },
  body: { flexGrow: 1, padding: 20, gap: space.lg, width: '100%', maxWidth: 630, alignSelf: 'center' },
});
