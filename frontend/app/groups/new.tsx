import { router } from 'expo-router';
import { Text } from 'react-native';
import { useState } from 'react';
import { Screen } from '@/shared/ui/Screen';
import { SavingButton as Button } from '@/shared/ui/SavingButton';
import { Field, ui } from '@/shared/ui/Kit';

import { useCreateGroup } from '@/features/groups/api/useGroupCommands';
export default function NewGroup() {
  const [name, set] = useState(''),
    create = useCreateGroup();
  return (
    <Screen>
      <Text style={ui.heading}>Đặt tên nhóm</Text>
      <Text style={ui.note}>Sau khi tạo, bạn có thể mời bạn bè bằng mã QR hoặc liên kết.</Text>
      <Field
        label="Tên nhóm"
        placeholder="Ví dụ: Đà Lạt cuối tuần"
        maxLength={100}
        value={name}
        onChangeText={set}
      />
      {create.isError && <Text style={ui.error}>Không thể tạo nhóm. Kiểm tra tên nhóm và thử lại.</Text>}
      <Button
        title="Tạo nhóm"
        saving={create.isPending}
        disabled={!name.trim()}
        onPress={() =>
          create.mutate(name.trim(), {
            onSuccess: (g) => router.replace({ pathname: '/groups/[groupId]', params: { groupId: g.groupId } }),
          })
        }
      />
    </Screen>
  );
}
