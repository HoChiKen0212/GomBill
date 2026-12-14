import type React from 'react';
import { useState } from 'react';
import { StyleSheet, Text, TextInput } from 'react-native';
import { SavingButton } from '@/shared/ui/SavingButton';
import { Screen } from '@/shared/ui/Screen';
import { colors, radius, space } from '@/shared/ui/theme';

/** Form email/mật khẩu tối giản để chạy được app với emulator. TODO(FE): UI thật + validate + lỗi Firebase Auth tiếng Việt. */
export function AuthForm({
  submitLabel,
  withName = false,
  onSubmit,
  busy,
  error,
  footer,
}: {
  submitLabel: string;
  withName?: boolean;
  onSubmit: (v: { fullName: string; email: string; password: string }) => void;
  busy: boolean;
  error?: string | null;
  footer?: React.ReactNode;
}) {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  return (
    <Screen>
      {withName ? <TextInput style={styles.input} placeholder="Họ tên" value={fullName} onChangeText={setFullName} /> : null}
      <TextInput style={styles.input} placeholder="Email" autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} />
      <TextInput style={styles.input} placeholder="Mật khẩu" secureTextEntry value={password} onChangeText={setPassword} />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <SavingButton title={submitLabel} saving={busy} onPress={() => onSubmit({ fullName, email, password })} />
      {footer}
    </Screen>
  );
}

const styles = StyleSheet.create({
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: space.md },
  error: { color: colors.negative },
});
