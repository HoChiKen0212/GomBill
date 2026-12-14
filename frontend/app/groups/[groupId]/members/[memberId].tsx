import { PlaceholderScreen } from '@/shared/ui/PlaceholderScreen';

export default function Route() {
  return (
    <PlaceholderScreen
      code="S19 · US-05"
      title="Chi tiết thành viên"
      reads={['group-db/groups/{g}']}
      writes={['PATCH/DELETE members/{m} (If-Match cho PATCH)', 'POST members/{m}/claim-links']}
      hooks={['useGroup']}
    />
  );
}
