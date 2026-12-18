import { useState, type ReactNode } from 'react';
import { StyleSheet, Text, View, TextInput, type TextInputProps } from 'react-native';
import { colors as c, shadow } from './theme';
import { Glyph, type GlyphName } from './Glyph';
import { Tap } from './Motion';

export function Brand({ light = false }: { light?: boolean }) {
  return (
    <View style={[ui.line, { gap: 8 }]}>
      <View style={[ui.logo, { width: 34, height: 34, borderRadius: 11, transform: [{ rotate: '-8deg' }] }]}>
        <Glyph name="receipt" size={22} />
      </View>
      <Text style={[ui.heading, { fontSize: 24, letterSpacing: -1.1 }, light && { color: '#fff' }]}>GomBill</Text>
    </View>
  );
}
export function Field({
  label,
  icon,
  trailing,
  onFocus,
  onBlur,
  style,
  ...props
}: TextInputProps & { label: string; icon?: GlyphName; trailing?: ReactNode }) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ gap: 7 }}>
      <Text style={ui.label}>{label}</Text>
      <View
        style={[
          ui.line,
          ui.input,
          focused && { borderColor: c.primary, boxShadow: '0 0 0 3px rgba(99,69,235,.11)' },
        ]}
      >
        {icon && <Glyph name={icon} size={20} color={focused ? c.primary : c.textMuted} />}
        <TextInput
          accessibilityLabel={label}
          selectionColor={c.primary}
          placeholderTextColor="#89889E"
          {...props}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[{ flex: 1, padding: 0, fontSize: 16, color: c.text, minHeight: 50 }, style]}
        />
        {trailing}
      </View>
    </View>
  );
}
export function Row({
  title,
  detail,
  onPress,
  icon,
  tint = c.lavender,
}: {
  title: string;
  detail?: string;
  onPress?: () => void;
  icon?: GlyphName;
  tint?: string;
}) {
  const content = (
    <>
      {icon && (
        <View style={[ui.logo, { backgroundColor: tint }]}>
          <Glyph name={icon} size={20} />
        </View>
      )}
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={ui.bold}>{title}</Text>
        {detail ? <Text style={ui.note}>{detail}</Text> : null}
      </View>
      {onPress && <Glyph name="chevron" color={c.textMuted} size={18} />}
    </>
  );
  return onPress ? (
    <Tap onPress={onPress} style={[ui.card, ui.line]}>
      {content}
    </Tap>
  ) : (
    <View style={[ui.card, ui.line]}>{content}</View>
  );
}
export const ui = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  logo: {
    width: 44,
    height: 44,
    backgroundColor: c.lime,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 15,
  },
  heading: { fontSize: 28, fontWeight: '800', letterSpacing: -0.85, color: c.text },
  bold: { fontSize: 16, fontWeight: '700', letterSpacing: -0.25, color: c.text },
  label: { fontSize: 14, fontWeight: '600', color: c.text },
  note: { fontSize: 14, color: c.textMuted, lineHeight: 20 },
  card: {
    backgroundColor: c.surface,
    borderRadius: 21,
    padding: 17,
    gap: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    boxShadow: shadow,
  },
  input: {
    backgroundColor: c.surface,
    borderColor: '#DEDDEE',
    borderWidth: 1.2,
    paddingHorizontal: 15,
    borderRadius: 16,
    minHeight: 54,
  },
  error: { color: c.negative, fontWeight: '500' },
  hero: { backgroundColor: '#4223AF', padding: 21, gap: 11, borderRadius: 26, overflow: 'hidden' },
  amount: { fontSize: 30, fontWeight: '800', color: 'white', letterSpacing: -0.8, fontVariant: ['tabular-nums'] },
  link: { color: c.primary, fontWeight: '700', fontSize: 14 },
  pill: {
    alignSelf: 'flex-start',
    backgroundColor: c.lavender,
    borderRadius: 22,
    paddingVertical: 7,
    paddingHorizontal: 12,
  },
});
