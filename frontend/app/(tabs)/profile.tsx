import { PlaceholderScreen } from '@/shared/ui/PlaceholderScreen';

export default function Route() {
  return (
    <PlaceholderScreen
      code="S22 · US-12"
      title="Tài khoản & cài đặt"
      reads={['identity-db/users/{uid}', 'GET /v1/me/notification-preferences']}
      writes={['PATCH /v1/me', 'DELETE /v1/me', 'Đăng xuất: useAuth().signOut']}
      hooks={['useMe', 'useAuth']}
    />
  );
}
