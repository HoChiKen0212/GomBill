import { Wash } from '@/shared/ui/Artwork';
import { router, useLocalSearchParams } from 'expo-router';
import { Text, View } from 'react-native';

import { Screen } from '@/shared/ui/Screen';
import { SavingButton as Button } from '@/shared/ui/SavingButton';
import { Row, ui } from '@/shared/ui/Kit';
import { LoadingState, ErrorState } from '@/shared/ui/States';
import { useGroup } from '@/features/groups/realtime/useGroup';
import { formatDate } from '@/shared/lib/date';
import { formatVnd } from '@/shared/lib/money';
import { useExpense } from '@/features/expenses/realtime/useExpenses';
import { useUid } from '@/features/auth/AuthProvider';
export default function Expense() {
  const { expenseId } = useLocalSearchParams<{ expenseId: string }>();
  const { groupId } = useLocalSearchParams<{ groupId: string }>();
  const { view, loading } = useGroup(groupId);
  const exp = useExpense(groupId, expenseId),
    uid = useUid();
  if (exp.loading) return <LoadingState />;
  if (loading) return <LoadingState />;
  if (!view) return <ErrorState message="Không tìm thấy nhóm." />;
  const e = exp.data;
  if (!e || e.status === 'DELETED') return <ErrorState message="Khoản chi không còn khả dụng." />;
  return (
    <Screen>
      <View style={ui.hero}>
        <Wash dark />
        <Text style={{ color: 'white' }}>{e.title}</Text>
        <Text style={ui.amount}>{formatVnd(e.totalAmount)}</Text>
        <Text style={{ color: '#D9FF76' }}>
          {view.memberName(e.paidBy)} đã trả · {formatDate(e.expenseDate)}
        </Text>
      </View>
      {e.note ? <Text style={ui.note}>{e.note}</Text> : null}
      <Text style={ui.bold}>Phần của từng người</Text>
      {e.splits.map((s) => (
        <Row icon="person" key={s.memberId} title={view.memberName(s.memberId)} detail={formatVnd(s.owedAmount)} />
      ))}
      {!view.readOnly && (view.isAdmin || e.createdBy === uid || e.createdBy === view.myMemberId) && (
        <Button
          title="Sửa khoản chi"
          onPress={() =>
            router.push({
              pathname: '/groups/[groupId]/expenses/[expenseId]/edit',
              params: { groupId, expenseId },
            })
          }
        />
      )}
    </Screen>
  );
}
