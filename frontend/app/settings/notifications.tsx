import { router } from 'expo-router';
import { Text, View } from 'react-native';
import { useState } from 'react';
import { Screen } from '@/shared/ui/Screen';
import { SavingButton as Button } from '@/shared/ui/SavingButton';
import { Field, ui } from '@/shared/ui/Kit';
import { LoadingState, ErrorState } from '@/shared/ui/States';
import { Switch } from 'react-native';
import { useQuery, useMutation } from '@tanstack/react-query';
import { api, unwrap } from '@/data/api';
const path = '/v1/me/notification-preferences';
export default function Settings() {
  const prefs = useQuery({ queryKey: ['notificationPreferences'], queryFn: () => unwrap(api.GET(path)) });
  const [enabled, set] = useState<boolean>(),
    [from, start] = useState<string>(),
    [to, end] = useState<string>();
  const data = prefs.data,
    active = enabled ?? data?.autoReminder.default ?? false;
  const quietHours = { start: from ?? data?.quietHours.start ?? '', end: to ?? data?.quietHours.end ?? '' };
  const save = useMutation({
    mutationFn: () =>
      unwrap(
        api.PUT(path, {
          body: { autoReminder: { default: active, byGroup: data?.autoReminder.byGroup ?? {} }, quietHours },
        }),
      ),
    onSuccess: () => {
      void prefs.refetch();
      router.back();
    },
  });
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
      {save.isError && <Text style={ui.error}>Không lưu được cài đặt.</Text>}
      <Button
        title="Lưu thay đổi"
        disabled={!Object.values(quietHours).every((t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t))}
        saving={save.isPending}
        onPress={() => save.mutate()}
      />
    </Screen>
  );
}
