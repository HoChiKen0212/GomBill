import { useState } from 'react';
import { router } from 'expo-router';
import { Image, Text, View } from 'react-native';
import type { ExpenseDoc, WithId } from '@/data/models';
import { useDemo } from '@/features/auth/AuthProvider';
import type { GroupView } from '@/features/groups/realtime/useGroup';
import { formatDateTime } from '@/shared/lib/date';
import { formatVnd } from '@/shared/lib/money';
import { SavingButton } from '@/shared/ui/SavingButton';
import { Row, ui } from '@/shared/ui/Kit';
import { HistoryList } from '@/shared/ui/HistoryList';
import { RequestError } from '@/shared/ui/RequestError';
import { confirmAction } from '@/shared/ui/confirmAction';
import { useDeleteExpense, useExpenseHistory, useReceiptDownloadUrl } from '../api/useExpenseCommands';

export function ExpenseDetails({ view, expense }: { view: GroupView; expense: WithId<ExpenseDoc> }) {
  const groupId = view.group.id;
  const expenseId = expense.id;
  const demo = useDemo();
  const [open, setOpen] = useState(false);
  const [failedImage, setFailedImage] = useState(false);
  const history = useExpenseHistory(groupId, expenseId, open);
  const receipt = useReceiptDownloadUrl(groupId, expense.receiptPath);
  const remove = useDeleteExpense(groupId, expenseId);
  const canEdit = !view.readOnly && (view.isAdmin || view.myMemberId === expense.createdBy || view.myMemberId === expense.paidBy);
  if (demo) return null;

  return (
    <View style={{ gap: 12 }}>
      {!!expense.receiptPath && (
        <View style={ui.card}>
          <Text style={ui.bold}>Ảnh hóa đơn</Text>
          {receipt.isFetching ? <Text style={ui.note}>Đang tải ảnh…</Text> : receipt.data && !failedImage ? (
            <Image source={{ uri: receipt.data.downloadUrl }} resizeMode="contain" style={{ height: 270 }}
              accessibilityLabel="Ảnh hóa đơn" onError={() => setFailedImage(true)} />
          ) : (
            <Row title="Không tải được ảnh" detail="Chạm để thử lại"
              onPress={() => { setFailedImage(false); void receipt.refetch(); }} />
          )}
        </View>
      )}
      <HistoryList title="Lịch sử khoản chi" open={open} toggle={() => setOpen(!open)} query={history}
        render={(item) => <Row key={item.version}
          title={'V' + item.version + ' · ' + item.snapshot.title + ' · ' + formatVnd(item.snapshot.totalAmount)}
          detail={view.memberName(item.changedBy) + ' · ' + formatDateTime(item.changedAt)} />} />
      {canEdit && (
        <>
          <SavingButton title="Sửa khoản chi" disabled={remove.isPending} onPress={() =>
            router.push({ pathname: '/groups/[groupId]/expenses/[expenseId]/edit', params: { groupId, expenseId } })
          } />
          <SavingButton title="Xóa khoản chi" variant="secondary" saving={remove.isPending}
            onPress={() => confirmAction('Xóa khoản chi?', expense.title + ' · ' + formatVnd(expense.totalAmount),
              'Xóa', () => remove.mutate(expense.version, { onSuccess: () => router.back() }))} />
          <RequestError error={remove.error} />
        </>
      )}
    </View>
  );
}
