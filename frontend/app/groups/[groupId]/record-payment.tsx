import { PlaceholderScreen } from '@/shared/ui/PlaceholderScreen';

export default function Route() {
  return (
    <PlaceholderScreen
      code="S15 · US-11"
      title="Ghi nhận tiền mặt"
      reads={['group-db/groups/{g}', 'ledger-db/balances/{g}']}
      writes={['POST settlements:record (Idempotency-Key)']}
      hooks={['useRecordSettlement', 'useBalances', 'useGroup']}
    />
  );
}
