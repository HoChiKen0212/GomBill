import { router } from 'expo-router';
import { Switch, Text, View } from 'react-native';
import { useState } from 'react';
import { Screen } from '@/shared/ui/Screen';
import { SavingButton as Button } from '@/shared/ui/SavingButton';
import { Field, ui } from '@/shared/ui/Kit';
import { Tap } from '@/shared/ui/Motion';
import { LoadingState, ErrorState } from '@/shared/ui/States';
import { RequestError } from '@/shared/ui/RequestError';
import { useMyGroups } from '@/features/groups/realtime/useMyGroups';
import {
  useNotificationPreferences,
  useUpdateNotificationPreferences,
} from '@/features/notifications/api/useNotificationCommands';

export default function Settings() {
  const prefs = useNotificationPreferences();
  const groups = useMyGroups();
  const save = useUpdateNotificationPreferences();
  const [changes, setChanges] = useState<Record<string, boolean | null>>({});
  const [enabled, set] = useState<boolean>(),
    [from, start] = useState<string>(),
    [to, end] = useState<string>();
  const data = prefs.data,
    active = enabled ?? data?.autoReminder.default ?? false;
  const quietHours = { start: from ?? data?.quietHours.start ?? '', end: to ?? data?.quietHours.end ?? '' };
  if (prefs.isLoading) return <LoadingState />;
  if (!data) return <ErrorState message="Không tải được cài đặt." />;
  const activeGroups = groups.data?.filter(group => group.status === 'ACTIVE') ?? [];
  const byGroup = { ...data.autoReminder.byGroup };
  for (const [id, value] of Object.entries(changes)) {
    if (value === null) delete byGroup[id];
    else byGroup[id] = value;
  }
  const setGroup = (id: string, value: boolean | null) =>
    setChanges(current => ({ ...current, [id]: value }));
  return (
    <Screen>
      <View style={[ui.card, ui.line]}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={ui.bold}>Nhắc nợ tự động</Text>
          <Text style={ui.note}>Áp dụng cho các nhóm chưa có cài đặt riêng.</Text>
        </View>
        <Switch accessibilityLabel="Nhắc nợ mặc định" value={active} disabled={save.isPending} onValueChange={set} />
      </View>
      <Text style={ui.bold}>Giờ yên lặng</Text>
      <Text style={ui.note}>Nhập giờ theo định dạng 24 giờ, ví dụ 22:00.</Text>
      <Field label="Bắt đầu" value={quietHours.start} onChangeText={start} editable={!save.isPending} />
      <Field label="Kết thúc" value={quietHours.end} onChangeText={end} editable={!save.isPending} />
      <Text style={ui.bold}>Nhắc nợ theo nhóm</Text>
      {groups.loading ? <Text style={ui.note}>Đang tải nhóm…</Text> : groups.error ? (
        <Text style={ui.error}>Không tải được nhóm. Các cài đặt riêng vẫn được giữ.</Text>
      ) : activeGroups.length === 0 ? (
        <Text style={ui.note}>Bạn chưa có nhóm đang hoạt động.</Text>
      ) : activeGroups.map(group => (
        <View key={group.id} style={[ui.card, ui.line]}>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={ui.bold}>{group.name}</Text>
            {byGroup[group.id] === undefined ? (
              <Text style={ui.note}>Theo mặc định</Text>
            ) : (
              <Tap accessibilityLabel={'Dùng mặc định cho ' + group.name} disabled={save.isPending}
                onPress={() => setGroup(group.id, null)} style={{ paddingVertical: 8 }}>
                <Text style={ui.link}>Dùng lại mặc định</Text>
              </Tap>
            )}
          </View>
          <Switch accessibilityLabel={'Nhắc nợ cho ' + group.name} disabled={save.isPending}
            value={byGroup[group.id] ?? active} onValueChange={value => setGroup(group.id, value)} />
        </View>
      ))}
      <RequestError error={save.error} />
      <Button
        title="Lưu thay đổi"
        disabled={!Object.values(quietHours).every((t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t))}
        saving={save.isPending}
        onPress={() => save.mutate(
          { autoReminder: { default: active, byGroup }, quietHours },
          { onSuccess: () => router.back() },
        )}
      />
    </Screen>
  );
}
