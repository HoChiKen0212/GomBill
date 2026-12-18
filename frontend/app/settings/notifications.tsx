import { router } from 'expo-router';
import { Switch, Text, View } from 'react-native';
import { useState } from 'react';
import { Screen } from '@/shared/ui/Screen';
import { SavingButton as Button } from '@/shared/ui/SavingButton';
import { Field, ui } from '@/shared/ui/Kit';
import { LoadingState, ErrorState } from '@/shared/ui/States';
import { RequestError } from '@/shared/ui/RequestError';
import {
  useNotificationPreferences,
  useUpdateNotificationPreferences,
} from '@/features/notifications/api/useNotificationCommands';

export default function Settings() {
  const prefs = useNotificationPreferences();
  const save = useUpdateNotificationPreferences();
  const [enabled, set] = useState<boolean>(),
    [from, start] = useState<string>(),
    [to, end] = useState<string>();
  const data = prefs.data,
    active = enabled ?? data?.autoReminder.default ?? false;
  const quietHours = { start: from ?? data?.quietHours.start ?? '', end: to ?? data?.quietHours.end ?? '' };
  if (prefs.isLoading) return <LoadingState />;
  if (!data) return <ErrorState message="Không tải được cài đặt." />;
  return (
    <Screen>
      <View style={[ui.card, ui.line]}>
        <Text style={[ui.bold, { flex: 1 }]}>Nhắc nợ tự động</Text>
        <Switch value={active} onValueChange={set} />
      </View>
      <Text style={ui.bold}>Giờ yên lặng</Text>
      <Text style={ui.note}>Nhập giờ theo định dạng 24 giờ, ví dụ 22:00.</Text>
      <Field label="Bắt đầu" value={quietHours.start} onChangeText={start} />
      <Field label="Kết thúc" value={quietHours.end} onChangeText={end} />
      <RequestError error={save.error} />
      <Button
        title="Lưu thay đổi"
        disabled={!Object.values(quietHours).every((t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t))}
        saving={save.isPending}
        onPress={() => save.mutate(
          { autoReminder: { ...data.autoReminder, default: active }, quietHours },
          { onSuccess: () => router.back() },
        )}
      />
    </Screen>
  );
}
