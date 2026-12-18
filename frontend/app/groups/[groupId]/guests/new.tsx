import { router, useLocalSearchParams } from 'expo-router';
import { Text } from 'react-native';
import { useState } from 'react';
import { Screen } from '@/shared/ui/Screen';
import { SavingButton as Button } from '@/shared/ui/SavingButton';
import { Field, ui } from '@/shared/ui/Kit';
import { LoadingState, ErrorState } from '@/shared/ui/States';
import { useGroup } from '@/features/groups/realtime/useGroup';
import { useMutation } from '@tanstack/react-query';
import { api, unwrap } from '@/data/api';
import { useIdempotencyKey } from '@/shared/lib/idempotency';
export default function Guest() {
  const { groupId } = useLocalSearchParams<{ groupId: string }>();
  const { view, loading } = useGroup(groupId);
  const [name, set] = useState(''),
    key = useIdempotencyKey();
  const add = useMutation({
    mutationFn: () =>
      unwrap(
        api.POST('/v1/groups/{groupId}/guests', {
          params: { path: { groupId }, header: { 'Idempotency-Key': key.current() } },
          body: { displayName: name.trim() },
        }),
      ),
    onSuccess: () => router.back(),
  });
  if (loading) return <LoadingState />;
  if (!view) return <ErrorState message="Không tìm thấy nhóm." />;
  return (
    <Screen>
      <Text style={ui.heading}>{view.group.name}</Text>
      <Text style={ui.note}>Khách có thể tham gia chia tiền mà chưa cần tài khoản.</Text>
      <Field label="Tên khách" value={name} onChangeText={set} />
      {add.isError && <Text style={ui.error}>Không thể thêm khách. Kiểm tra tên và thử lại.</Text>}
      <Button
        title="Thêm khách"
        saving={add.isPending}
        disabled={!name.trim() || !view.isAdmin || view.isArchived}
        onPress={() => add.mutate()}
      />
    </Screen>
  );
}
