import { PlaceholderScreen } from '@/shared/ui/PlaceholderScreen';

export default function Route() {
  return (
    <PlaceholderScreen
      code="S22 · US-12"
      title="Cài đặt thông báo"
      reads={['GET /v1/me/notification-preferences']}
      writes={['PUT /v1/me/notification-preferences']}
      hooks={[]}
    />
  );
}
