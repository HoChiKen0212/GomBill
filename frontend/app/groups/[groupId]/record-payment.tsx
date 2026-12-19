import { router, useLocalSearchParams } from 'expo-router';
import { Alert, Text, View } from 'react-native';
import { useState } from 'react';
import { Screen } from '@/shared/ui/Screen';
import { SavingButton as Button } from '@/shared/ui/SavingButton';
import { Field, Row, ui } from '@/shared/ui/Kit';
import { LoadingState, ErrorState } from '@/shared/ui/States';
import { RequestError } from '@/shared/ui/RequestError';
import { useGroup } from '@/features/groups/realtime/useGroup';
import { useRecordSettlement } from '@/features/settlements/api/useSettlementCommands';
import { formatVnd, formatDigits, MAX_TOTAL, sanitizeAmountInput } from '@/shared/lib/money';

export default function Cash() {
  const { groupId, fromMemberId, toMemberId, amount: initialAmount } = useLocalSearchParams<{
    groupId: string;
    fromMemberId?: string;
    toMemberId?: string;
    amount?: string;
  }>();
  const { view, loading } = useGroup(groupId);
  const save = useRecordSettlement(groupId);
  const [payer, setPayer] = useState(fromMemberId);
  const [to, setPayee] = useState(toMemberId ?? '');
  const [note, setNote] = useState('');
  const [digits, setDigits] = useState(() =>
    typeof initialAmount === 'string' && /^\d+$/.test(initialAmount) && Number(initialAmount) <= MAX_TOTAL
      ? initialAmount
      : '',
  );
  if (loading) return <LoadingState />;
  if (!view) return <ErrorState message="Không tìm thấy nhóm." />;
  const from = payer ?? view.myMemberId ?? '';
  const amount = Number(digits);
  const busy = save.isPending || save.isSuccess;
  const canRecord =
    !view.readOnly && !!view.myMemberId && amount > 0 && from !== to && note.length <= 200 &&
    view.activeMembers.some((m) => m.memberId === from) &&
    view.activeMembers.some((m) => m.memberId === to) &&
    (view.isAdmin || from === view.myMemberId || to === view.myMemberId);

  const record = () => {
    if (!canRecord || busy) return;
    const payeeName = view.memberName(to);
    Alert.alert(`Ghi nhận ${formatVnd(amount)}?`, `${view.memberName(from)} → ${payeeName}`, [
      { text: 'Quay lại', style: 'cancel' },
      {
        text: 'Xác nhận',
        onPress: () => save.mutate({
          fromMemberId: from, toMemberId: to, amount, ...(note.trim() && { note: note.trim() }),
        }, {
          onSuccess: ({ status }) => {
            const pending = status === 'PENDING';
            Alert.alert(
              pending ? 'Đã gửi' : 'Đã ghi nhận',
              pending
                ? `Chờ ${payeeName} xác nhận khoản thanh toán ${formatVnd(amount)}.`
                : `${view.memberName(from)} đã trả ${payeeName} ${formatVnd(amount)}.`,
              [{ text: 'Đóng', onPress: () => router.back() }],
            );
          },
        }),
      },
    ]);
  };

  return (
    <Screen>
      <Text style={ui.note}>Kiểm tra người trả, người nhận và số tiền trước khi ghi nhận.</Text>
      {['Người trả', 'Người nhận'].map((label, i) => (
        <View key={label} style={{ gap: 8 }}>
          <Text style={ui.bold}>{label}</Text>
          {view.activeMembers.map((m) => (
            <Row
              key={m.memberId}
              title={((i ? to : from) === m.memberId ? '✓  ' : '') + m.displayName}
              onPress={busy ? undefined : () => (i ? setPayee : setPayer)(m.memberId)}
            />
          ))}
        </View>
      ))}
      <Field
        label="Số tiền (đ)"
        keyboardType="number-pad"
        value={formatDigits(digits)}
        editable={!busy}
        onChangeText={(v) => setDigits(sanitizeAmountInput(v))}
      />
      <Field label="Ghi chú" placeholder="Không bắt buộc" value={note} onChangeText={setNote}
        editable={!busy} multiline maxLength={200} style={{ paddingVertical: 12 }}
        trailing={<Text style={ui.note}>{note.length}/200</Text>} />
      <RequestError error={save.error} fallback="Không thể ghi nhận tiền mặt. Vui lòng thử lại." />
      <Button
        title="Ghi nhận tiền mặt"
        saving={save.isPending}
        disabled={!canRecord || busy}
        onPress={record}
      />
    </Screen>
  );
}
