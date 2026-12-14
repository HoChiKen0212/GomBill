import { PlaceholderScreen } from '@/shared/ui/PlaceholderScreen';

export default function Route() {
  return (
    <PlaceholderScreen
      code="S16 · US-10"
      title="Chi tiết tất toán"
      reads={['ledger-db/groups/{g}/settlements/{s}']}
      writes={['POST :confirm', 'POST :reject {reason}', 'POST :cancel']}
      hooks={['useSettlement', 'useSettlementTransitions']}
    />
  );
}
