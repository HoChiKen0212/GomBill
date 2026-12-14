import { PlaceholderScreen } from '@/shared/ui/PlaceholderScreen';

export default function Route() {
  return (
    <PlaceholderScreen
      code="S06 · US-02"
      title="Tạo nhóm"
      reads={[]}
      writes={['POST /v1/groups (Idempotency-Key)']}
      hooks={['useCreateGroup']}
    />
  );
}
