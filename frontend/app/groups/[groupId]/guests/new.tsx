import { router, useLocalSearchParams } from 'expo-router';
import { Text } from 'react-native';
import { useState } from 'react';
import { Screen } from '@/shared/ui/Screen';
import { SavingButton as Button } from '@/shared/ui/SavingButton';
import { Field, ui } from '@/shared/ui/Kit';
import { LoadingState, ErrorState } from '@/shared/ui/States';
import { useGroup } from '@/features/groups/realtime/useGroup';
import { useAddGuest } from '@/features/groups/api/useGroupCommands';
import { RequestError } from '@/shared/ui/RequestError';

export default function Guest() {
  const { groupId } = useLocalSearchParams<{ groupId: string }>();
  const { view, loading } = useGroup(groupId);
  const [name, set] = useState('');
  const add = useAddGuest(groupId);
  if (loading) return <LoadingState />;
  if (!view) return <ErrorState message="Không tìm thấy nhóm." />;
  return (
    <Screen>
      <Text style={ui.heading}>{view.group.name}</Text>
      <Text style={ui.note}>Khách có thể tham gia chia tiền mà chưa cần tài khoản.</Text>
      <Field label="Tên khách" value={name} onChangeText={set} maxLength={50} />
      <RequestError error={add.error} />
      <Button
        title="Thêm khách"
        saving={add.isPending}
        disabled={!name.trim() || view.readOnly}
        onPress={() => add.mutate({ displayName: name.trim() }, { onSuccess: () => router.back() })}
      />
    </Screen>
  );
}
