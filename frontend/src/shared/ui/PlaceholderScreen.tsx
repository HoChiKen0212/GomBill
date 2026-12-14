import { StyleSheet, Text, View } from 'react-native';
import { Screen } from './Screen';
import { colors, radius, space } from './theme';

/**
 * Màn hình giữ chỗ của template: ghi rõ mã màn (FE-02), dữ liệu đọc, API ghi và hook có sẵn
 * để bạn FE thay bằng UI thật mà không phải tra lại tài liệu.
 */
export function PlaceholderScreen({
  code,
  title,
  reads = [],
  writes = [],
  hooks = [],
}: {
  code: string;
  title: string;
  reads?: string[];
  writes?: string[];
  hooks?: string[];
}) {
  return (
    <Screen>
      <Text style={styles.code}>{code} · TODO(FE)</Text>
      <Text style={styles.title}>{title}</Text>
      <Section label="Đọc (realtime/REST)" items={reads} />
      <Section label="Ghi (REST)" items={writes} />
      <Section label="Hook có sẵn" items={hooks} />
    </Screen>
  );
}

function Section({ label, items }: { label: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <View style={styles.card}>
      <Text style={styles.label}>{label}</Text>
      {items.map((i) => (
        <Text key={i} style={styles.item}>
          • {i}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  code: { color: colors.textMuted, fontSize: 12 },
  title: { fontSize: 22, fontWeight: '700', color: colors.text },
  card: { backgroundColor: colors.surface, borderRadius: radius.md, padding: space.md, gap: space.xs },
  label: { fontWeight: '600', color: colors.text },
  item: { color: colors.textMuted, fontFamily: 'monospace', fontSize: 12 },
});
