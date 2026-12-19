import { router, useLocalSearchParams } from 'expo-router';
import { Alert, Image, Text, View } from 'react-native';
import { useState } from 'react';
import { Screen } from '@/shared/ui/Screen';
import { SavingButton as Button } from '@/shared/ui/SavingButton';
import { Field, Row, ui } from '@/shared/ui/Kit';
import { LoadingState, ErrorState } from '@/shared/ui/States';
import { RequestError } from '@/shared/ui/RequestError';
import { latestMutationError } from '@/shared/lib/errors';
import { useDemo } from '@/features/auth/AuthProvider';
import { useGroup } from '@/features/groups/realtime/useGroup';
import { useSettlement } from '@/features/settlements/realtime/useSettlement';
import { useSettlementProofUrl, useSettlementTransitions } from '@/features/settlements/api/useSettlementCommands';
import { formatVnd } from '@/shared/lib/money';

export default function Settlement() {
  const { groupId, settlementId } = useLocalSearchParams<{ groupId: string; settlementId: string }>();
  const demo = useDemo();
  const { view, loading } = useGroup(groupId);
  const item = useSettlement(groupId, settlementId),
    { confirm, reject, cancel } = useSettlementTransitions(groupId, settlementId),
    [reason, set] = useState('');
  if (item.loading) return <LoadingState />;
  if (loading) return <LoadingState />;
  if (!view) return <ErrorState message="Không tìm thấy nhóm." />;
  const s = item.data;
  if (!s) return <ErrorState message="Không tìm thấy giao dịch." />;
  const payer = view.myMemberId === s.fromMemberId;
  const payee = view.myMemberId === s.toMemberId;
  const canViewProof = !!s.proofPath && !!view.myMemberId && (view.isAdmin || payer || payee);
  const pending = !demo && (!view.readOnly || view.isArchived) && s.status === 'PENDING';
  const rejection = reason.trim();
  const canReject = rejection.length > 0 && rejection.length <= 200;
  const actionError = latestMutationError(confirm, reject, cancel);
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
      {canViewProof && <SettlementProof key={settlementId} groupId={groupId} settlementId={settlementId} />}
      {pending && payee && (
        <>
          <Text style={ui.note}>Chỉ xác nhận khi bạn đã nhận đủ tiền.</Text>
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
          <Field label="Lý do nếu chưa nhận" value={reason} onChangeText={set}
            placeholder="Nhập lý do để báo chưa nhận" multiline maxLength={200} editable={!busy}
            style={{ paddingVertical: 12 }} trailing={<Text style={ui.note}>{reason.length}/200</Text>} />
          <Button
            variant="secondary"
            title="Báo chưa nhận"
            disabled={busy || !canReject}
            onPress={() => canReject && !busy && reject.mutate(rejection, done)}
          />
        </>
      )}
      {pending && payer && (
        <Button title="Hủy yêu cầu" disabled={busy} onPress={() => cancel.mutate(undefined, done)} />
      )}
      <RequestError error={actionError} fallback="Không thể cập nhật giao dịch. Vui lòng thử lại." />
    </Screen>
  );
}

function SettlementProof({ groupId, settlementId }: { groupId: string; settlementId: string }) {
  const proof = useSettlementProofUrl(groupId, settlementId);
  const [failed, setFailed] = useState(false);
  return (
    <View style={ui.card}>
      <Text style={ui.bold}>Ảnh chuyển khoản</Text>
      {!proof.isFetching && <RequestError error={proof.error} fallback="Không tải được ảnh chuyển khoản." />}
      {proof.isFetching ? (
        <Text style={ui.note}>Đang tải ảnh…</Text>
      ) : proof.data && !proof.isError && !failed ? (
        <Image
          source={{ uri: proof.data.downloadUrl }}
          accessibilityLabel="Ảnh chuyển khoản"
          resizeMode="contain"
          style={{ width: '100%', height: 360 }}
          onError={() => setFailed(true)}
        />
      ) : (
        <Button title="Thử tải lại ảnh" variant="secondary" onPress={() => {
          setFailed(false);
          void proof.refetch();
        }} />
      )}
    </View>
  );
}
