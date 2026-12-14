import { refs } from '@/data/refs';
import { useLiveDoc } from '@/data/realtime';

/** S16 Chi tiết tất toán: ledger-db/groups/{g}/settlements/{paymentRef} */
export function useSettlement(groupId: string, settlementId: string) {
  return useLiveDoc(refs.settlement(groupId, settlementId), [groupId, settlementId]);
}
