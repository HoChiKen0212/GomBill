import { router, useLocalSearchParams } from 'expo-router';
import { Text, View } from 'react-native';
import { useState } from 'react';
import { Screen } from '@/shared/ui/Screen';
import { SavingButton as Button } from '@/shared/ui/SavingButton';
import { Field, Row, ui } from '@/shared/ui/Kit';
import { LoadingState, ErrorState } from '@/shared/ui/States';
import { useGroup } from '@/features/groups/realtime/useGroup';
import { useRecordSettlement } from '@/features/settlements/api/useSettlementCommands';
import { formatVnd, formatDigits, sanitizeAmountInput } from '@/shared/lib/money';
import { Alert } from 'react-native';
export default function Cash() {
  const { groupId } = useLocalSearchParams<{ groupId: string }>();
  const { view, loading } = useGroup(groupId);
  const save = useRecordSettlement(groupId),
    [from, send] = useState(''),
    [to, receive] = useState(''),
    [digits, set] = useState('');
  if (loading) return <LoadingState />;
  if (!view) return <ErrorState message="Không tìm thấy nhóm." />;
  const amount = Number(digits);
  return (
    <Screen>
      <Text style={ui.note}>Chọn người trả và người nhận. Công nợ sẽ cập nhật ngay khi xác nhận.</Text>
      {['Người trả', 'Người nhận'].map((label, i) => (
        <View key={label} style={{ gap: 8 }}>
          <Text style={ui.bold}>{label}</Text>
          {view.activeMembers.map((m) => (
            <Row
              key={m.memberId}
              title={((i ? to : from) === m.memberId ? '✓  ' : '') + m.displayName}
              onPress={() => (i ? receive : send)(m.memberId)}
            />
          ))}
        </View>
      ))}
      <Field
        label="Số tiền (đ)"
        keyboardType="number-pad"
        value={formatDigits(digits)}
        onChangeText={(v) => set(sanitizeAmountInput(v))}
      />
      {save.isError && <Text style={ui.error}>Không thể ghi nhận. Kiểm tra lại số tiền và công nợ.</Text>}
      <Button
        title="Ghi nhận tiền mặt"
        saving={save.isPending}
        disabled={
          view.isArchived ||
          !from ||
          !to ||
          from === to ||
          !amount ||
          (!view.isAdmin && from !== view.myMemberId && to !== view.myMemberId)
        }
        onPress={() =>
          Alert.alert('Ghi nhận ' + formatVnd(amount) + '?', view.memberName(from) + ' → ' + view.memberName(to), [
            { text: 'Quay lại' },
            {
              text: 'Xác nhận',
              onPress: () =>
                save.mutate({ fromMemberId: from, toMemberId: to, amount }, { onSuccess: () => router.back() }),
            },
          ])
        }
      />
    </Screen>
  );
}
