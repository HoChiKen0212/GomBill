import { useState } from 'react';
import { router } from 'expo-router';
import { useDemo } from '@/features/auth/AuthProvider';
import type { GroupView } from '@/features/groups/realtime/useGroup';
import { formatDateTime } from '@/shared/lib/date';
import { formatVnd } from '@/shared/lib/money';
import { HistoryList } from '@/shared/ui/HistoryList';
import { Row } from '@/shared/ui/Kit';
import { useSettlementHistory } from '../api/useSettlementCommands';

const statusLabels = {
  PENDING: 'Chờ xác nhận',
  CONFIRMED: 'Đã xác nhận',
  REJECTED: 'Chưa nhận được',
  CANCELLED: 'Đã hủy',
};

export function SettlementHistory({ view }: { view: GroupView }) {
  const groupId = view.group.id;
  const [open, setOpen] = useState(false);
  const demo = useDemo();
  const history = useSettlementHistory(groupId, open);
  if (demo) return null;
  return (
    <HistoryList title="Lịch sử thanh toán" open={open} toggle={() => setOpen(!open)} query={history}
      render={(item) => (
        <Row key={item.settlementId}
          title={view.memberName(item.fromMemberId) + ' → ' + view.memberName(item.toMemberId)}
          detail={[formatVnd(item.amount), statusLabels[item.status], formatDateTime(item.createdAt)].join(' · ')}
          onPress={() => router.push({
            pathname: '/groups/[groupId]/settlements/[settlementId]',
            params: { groupId, settlementId: item.settlementId },
          })} />
      )} />
  );
}
