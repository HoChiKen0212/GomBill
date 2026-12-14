import { PlaceholderScreen } from '@/shared/ui/PlaceholderScreen';

export default function Route() {
  return (
    <PlaceholderScreen
      code="S03"
      title="Quên mật khẩu"
      reads={[]}
      writes={['Firebase Auth sendPasswordResetEmail']}
      hooks={['useResetPassword']}
    />
  );
}
