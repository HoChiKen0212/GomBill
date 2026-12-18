import { router } from 'expo-router';
import { Text } from 'react-native';
import { useState } from 'react';
import { Screen } from '@/shared/ui/Screen';
import { SavingButton as Button } from '@/shared/ui/SavingButton';
import { Field, Row, ui } from '@/shared/ui/Kit';

import { useResetPassword } from '@/features/auth/api/useEmailAuth';
export default function Reset() {
  const [email, set] = useState(''),
    reset = useResetPassword();
  return (
    <Screen>
      <Text style={ui.heading}>Đặt lại mật khẩu</Text>
      <Text style={ui.note}>Nhập email đã đăng ký để nhận liên kết đặt lại mật khẩu.</Text>
      <Field label="Email" keyboardType="email-address" autoCapitalize="none" value={email} onChangeText={set} />
      {reset.isSuccess ? (
        <Row
          title="Kiểm tra hộp thư"
          detail="Nếu email đã đăng ký, bạn sẽ nhận được liên kết."
          onPress={() => router.back()}
        />
      ) : (
        <Button
          title="Gửi liên kết"
          saving={reset.isPending}
          disabled={!email.trim()}
          onPress={() => reset.mutate(email)}
        />
      )}
      {reset.isError && <Text style={ui.error}>Không thể gửi email. Vui lòng thử lại.</Text>}
    </Screen>
  );
}
