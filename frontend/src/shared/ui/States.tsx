import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, space } from './theme';

/** Trạng thái chuẩn mọi màn hình phải có (FE-02 mục 5) */
export function LoadingState() {
  // TODO(FE): thay bằng Skeleton theo hình dạng nội dung
  return (
    <View style={styles.center}>
      <ActivityIndicator />
    </View>
  );
}

export function EmptyState({ message, actionLabel, onAction }: { message: string; actionLabel?: string; onAction?: () => void }) {
  return (
    <View style={styles.center}>
      <Text style={styles.message}>{message}</Text>
      {actionLabel && onAction ? (
        <Pressable accessibilityRole="button" onPress={onAction}>
          <Text style={styles.action}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return <EmptyState message={message} actionLabel={onRetry ? 'Thử lại' : undefined} onAction={onRetry} />;
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.md, padding: space.xl },
  message: { color: colors.textMuted, textAlign: 'center' },
  action: { color: colors.primary, fontWeight: '600' },
});
