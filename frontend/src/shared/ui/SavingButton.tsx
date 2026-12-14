import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';
import { useIsOnline } from './OfflineBanner';
import { colors, radius, space } from './theme';

/** Nút ghi: hiện "Đang lưu…", chặn bấm lặp, tự vô hiệu khi offline (G16). */
export function SavingButton({
  title,
  onPress,
  saving,
  disabled,
  variant = 'primary',
}: {
  title: string;
  onPress: () => void;
  saving?: boolean;
  disabled?: boolean;
  variant?: 'primary' | 'secondary';
}) {
  const online = useIsOnline();
  const inactive = disabled || saving || !online;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy: saving }}
      disabled={inactive}
      onPress={onPress}
      style={[styles.base, variant === 'primary' ? styles.primary : styles.secondary, inactive && styles.inactive]}
    >
      {saving ? <ActivityIndicator color={variant === 'primary' ? '#fff' : colors.primary} /> : null}
      <Text style={variant === 'primary' ? styles.primaryText : styles.secondaryText}>
        {saving ? 'Đang lưu…' : title}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { flexDirection: 'row', gap: space.sm, alignItems: 'center', justifyContent: 'center', paddingVertical: space.md, borderRadius: radius.md },
  primary: { backgroundColor: colors.primary },
  secondary: { borderWidth: 1, borderColor: colors.primary },
  inactive: { opacity: 0.5 },
  primaryText: { color: '#fff', fontWeight: '600' },
  secondaryText: { color: colors.primary, fontWeight: '600' },
});
