import { ActivityIndicator, Text } from 'react-native';
import { useIsOnline } from './OfflineBanner';
import { colors as c } from './theme';
import { Tap } from './Motion';
import { Glyph, type GlyphName } from './Glyph';

export function SavingButton({
  title,
  onPress,
  saving,
  disabled,
  allowOffline = false,
  variant = 'primary',
  icon,
  busyLabel = 'Đang lưu…',
}: {
  title: string;
  onPress: () => void;
  saving?: boolean;
  disabled?: boolean;
  allowOffline?: boolean;
  variant?: 'primary' | 'secondary';
  icon?: GlyphName;
  busyLabel?: string;
}) {
  const online = useIsOnline();
  const inactive = !!disabled || !!saving || (!online && !allowOffline);
  const main = variant === 'primary',
    color = main ? '#fff' : c.primary;
  return (
    <Tap
      accessibilityState={{ disabled: inactive, busy: saving }}
      disabled={inactive}
      onPress={onPress}
      style={{
        minHeight: 54,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 10,
        borderRadius: 17,
        paddingVertical: 13,
        paddingHorizontal: 16,
        backgroundColor: main ? c.primary : c.lavender,
        opacity: inactive ? 0.55 : 1,
        boxShadow: main && !inactive ? '0 6px 14px rgba(99,69,235,.2)' : 'none',
      }}
    >
      {saving && <ActivityIndicator color={color} />}
      <Text style={{ color, fontWeight: '700', fontSize: 16, textAlign: 'center', flexShrink: 1 }}>
        {saving ? busyLabel : title}
      </Text>
      {!saving && icon && <Glyph name={icon} color={color} size={20} />}
    </Tap>
  );
}
