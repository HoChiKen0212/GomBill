import { PlaceholderScreen } from '@/shared/ui/PlaceholderScreen';

export default function Route() {
  return (
    <PlaceholderScreen
      code="S21 · US-13"
      title="Thông báo"
      reads={['notification-db/users/{uid}/inbox']}
      writes={['POST /v1/notifications:mark-read']}
      hooks={['useInbox', 'routeForNotification']}
    />
  );
}
