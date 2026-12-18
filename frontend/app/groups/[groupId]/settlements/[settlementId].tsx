import { router, useLocalSearchParams } from 'expo-router';
import { Text, View } from 'react-native';
import { useState } from 'react';
import { Screen } from '@/shared/ui/Screen';
import { SavingButton as Button } from '@/shared/ui/SavingButton';
import { Field, Row, ui } from '@/shared/ui/Kit';
import { LoadingState, ErrorState } from '@/shared/ui/States';
import { useGroup } from '@/features/groups/realtime/useGroup';
import { useSettlement } from '@/features/settlements/realtime/useSettlement';
import { useSettlementTransitions } from '@/features/settlements/api/useSettlementCommands';
import { formatVnd } from '@/shared/lib/money';
import { Alert } from 'react-native';
export default function Settlement() {
  const { settlementId } = useLocalSearchParams<{ settlementId: string }>();
  const { groupId } = useLocalSearchParams<{ groupId: string }>();
  const { view, loading } = useGroup(groupId);
  const item = useSettlement(groupId, settlementId),
    { confirm, reject, cancel } = useSettlementTransitions(groupId, settlementId),
    [reason, set] = useState('');
  if (item.loading) return <LoadingState />;
  if (loading) return <LoadingState />;
  if (!view) return <ErrorState message="Không tìm thấy nhóm." />;
  const s = item.data;
  if (!s) return <ErrorState message="Không tìm thấy giao dịch." />;
  const busy = confirm.isPending || cancel.isPending || reject.isPending,
    done = { onSuccess: () => router.back() };
  return (
    <Screen>
      <View style={ui.hero}>
        <Text style={{ color: 'white' }}>
          {
            { PENDING: 'Chờ xác nhận', CONFIRMED: 'Đã xác nhận', REJECTED: 'Chưa nhận tiền', CANCELLED: 'Đã hủy' }[
              s.status
            ]
          }
        </Text>
        <Text style={ui.amount}>{formatVnd(s.amount)}</Text>
        <Text style={{ color: 'white' }}>
          {view.memberName(s.fromMemberId)} → {view.memberName(s.toMemberId)}
        </Text>
      </View>
      <Row title={s.method === 'CASH' ? 'Tiền mặt' : 'VietQR'} detail={s.rejectReason || s.note || undefined} />
      {s.status === 'PENDING' && s.toMemberId === view.myMemberId && (
        <>
          <Button
            title="Đã nhận tiền"
            disabled={busy}
            onPress={() =>
              Alert.alert('Xác nhận đã nhận ' + formatVnd(s.amount) + '?', undefined, [
                { text: 'Quay lại' },
                { text: 'Xác nhận', onPress: () => confirm.mutate(undefined, done) },
              ])
            }
          />
          <Field label="Lý do nếu chưa nhận" value={reason} onChangeText={set} />
          <Button
            variant="secondary"
            title="Báo chưa nhận"
            disabled={busy || !reason.trim()}
            onPress={() => reject.mutate(reason.trim(), done)}
          />
        </>
      )}
      {s.status === 'PENDING' && s.fromMemberId === view.myMemberId && (
        <Button title="Hủy yêu cầu" disabled={busy} onPress={() => cancel.mutate(undefined, done)} />
      )}
      {(confirm.error || cancel.error || reject.error) && (
        <Text style={ui.error}>Không thể cập nhật giao dịch.</Text>
      )}
    </Screen>
  );
}
