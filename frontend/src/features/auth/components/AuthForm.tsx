import { useState } from 'react';
import { router } from 'expo-router';
import {
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Brand, Field, ui } from '@/shared/ui/Kit';
import { Glyph } from '@/shared/ui/Glyph';
import { Tap, Reveal } from '@/shared/ui/Motion';
import { Mascot, Wash } from '@/shared/ui/Artwork';
import { SavingButton } from '@/shared/ui/SavingButton';
import { colors as c } from '@/shared/ui/theme';
import { isLocalDemoEmail } from '../AuthProvider';
import { demoEmail, demoPassword } from '../localDemo';

export function AuthForm({
  submitLabel,
  withName = false,
  onSubmit,
  busy,
  error,
}: {
  submitLabel: string;
  withName?: boolean;
  onSubmit: (v: { fullName: string; email: string; password: string }) => void;
  busy: boolean;
  error?: string | null;
}) {
  const [fullName, setName] = useState(''),
    [email, setEmail] = useState(''),
    [password, setPassword] = useState(''),
    [visible, show] = useState(false);
  const { height } = useWindowDimensions(),
    inset = useSafeAreaInsets();
  const hero = Math.min(305, Math.max(175, (height - inset.top - inset.bottom) * 0.32));
  const trial = __DEV__ && !withName && isLocalDemoEmail(demoEmail);
  const submit = () => onSubmit({ fullName, email, password });
  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: c.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <StatusBar style="light" />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ flexGrow: 1 }}
        bounces={false}
      >
        <View
          style={{
            height: hero + inset.top + 28,
            paddingTop: inset.top + 8,
            alignItems: 'center',
            backgroundColor: c.primary,
          }}
        >
          <Wash />
          <Reveal from="top">
            <Brand light />
          </Reveal>
          {withName && (
            <Tap
              accessibilityLabel="Quay lại"
              onPress={() => router.back()}
              style={[styles.back, { top: inset.top + 3 }]}
            >
              <Glyph name="back" color="white" />
            </Tap>
          )}
          <Reveal from="zoom" delay={80}>
            <Mascot size={hero - 41} />
          </Reveal>
        </View>
        <View
          style={{
            marginTop: -34,
            borderTopLeftRadius: 34,
            borderTopRightRadius: 34,
            backgroundColor: c.background,
            flex: 1,
          }}
        >
          <Reveal
            style={{
              paddingHorizontal: 24,
              paddingTop: 24,
              paddingBottom: inset.bottom + 18,
              width: '100%',
              maxWidth: 530,
              alignSelf: 'center',
              gap: 15,
            }}
          >
            <View style={{ gap: 5, marginBottom: 3 }}>
              <Text style={ui.heading}>{withName ? 'Tạo tài khoản' : 'Chào mừng trở lại!'}</Text>
              <Text style={ui.note}>
                {withName
                  ? 'Lập nhóm đầu tiên và mời bạn bè cùng tham gia.'
                  : 'Chia tiền nhanh, vui trọn từng cuộc hẹn.'}
              </Text>
            </View>
            {withName && (
              <Field
                icon="person"
                label="Họ và tên"
                placeholder="Tên của bạn"
                autoComplete="name"
                value={fullName}
                onChangeText={setName}
              />
            )}
            <Field
              icon="mail"
              label="Email"
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="ban@email.com"
              autoComplete="email"
              keyboardType="email-address"
              value={email}
              onChangeText={setEmail}
            />
            <View style={{ gap: 5 }}>
              <Field
                icon="lock"
                label="Mật khẩu"
                placeholder={withName ? 'Tối thiểu 6 ký tự' : 'Nhập mật khẩu'}
                autoCapitalize="none"
                autoComplete={withName ? 'new-password' : 'current-password'}
                secureTextEntry={!visible}
                value={password}
                onChangeText={setPassword}
                trailing={
                  <Tap
                    accessibilityLabel={visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    hitSlop={10}
                    onPress={() => show(!visible)}
                  >
                    <Glyph name={visible ? 'eyeOff' : 'eye'} size={20} color={c.textMuted} />
                  </Tap>
                }
              />
              {!withName && (
                <Tap
                  style={{ alignSelf: 'flex-end', paddingVertical: 7 }}
                  hitSlop={5}
                  onPress={() => router.push('/forgot-password')}
                >
                  <Text style={ui.link}>Quên mật khẩu?</Text>
                </Tap>
              )}
            </View>
            {error && (
              <Reveal from="right">
                <Text accessibilityRole="alert" style={ui.error}>
                  {error}
                </Text>
              </Reveal>
            )}
            <SavingButton
              title={submitLabel}
              busyLabel={withName ? 'Đang đăng ký…' : 'Đang đăng nhập…'}
              icon="arrowRight"
              allowOffline={!withName && isLocalDemoEmail(email)}
              disabled={!email.trim() || !password || (withName && !fullName.trim())}
              saving={busy}
              onPress={submit}
            />
            {trial && (
              <Tap
                disabled={busy}
                style={styles.demo}
                onPress={() => {
                  if (__DEV__) onSubmit({ fullName: '', email: demoEmail, password: demoPassword });
                }}
              >
                <Glyph name="sparkles" size={19} />
                <Text style={ui.bold}>Trải nghiệm bản demo</Text>
              </Tap>
            )}
            <Tap
              onPress={() => (withName ? router.back() : router.push('/sign-up'))}
              style={{ alignSelf: 'center', paddingVertical: 6 }}
            >
              <Text style={ui.note}>
                {withName ? 'Đã có tài khoản? ' : 'Chưa có tài khoản? '}
                <Text style={ui.link}>{withName ? 'Đăng nhập' : 'Đăng ký'}</Text>
              </Text>
            </Tap>
          </Reveal>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
const styles = StyleSheet.create({
  back: {
    position: 'absolute',
    left: 18,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FFFFFF25',
    alignItems: 'center',
    justifyContent: 'center',
  },
  demo: {
    flexDirection: 'row',
    backgroundColor: c.lime,
    borderRadius: 17,
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
  },
});
