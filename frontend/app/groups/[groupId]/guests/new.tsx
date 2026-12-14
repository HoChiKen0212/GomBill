import { PlaceholderScreen } from '@/shared/ui/PlaceholderScreen';

export default function Route() {
  return (
    <PlaceholderScreen
      code="S18 · US-04"
      title="Thêm khách"
      reads={['group-db/groups/{g}']}
      writes={['POST /v1/groups/{g}/guests (Idempotency-Key)']}
      hooks={['useGroup']}
    />
  );
}
