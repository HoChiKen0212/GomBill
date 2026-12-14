import { useSignUp } from '@/features/auth/api/useEmailAuth';
import { AuthForm } from '@/features/auth/components/AuthForm';

/** S02 · US-01 — sau đăng ký: me:bootstrap (AuthProvider) → gợi ý thiết lập ngân hàng (S04) */
export default function SignUpRoute() {
  const signUp = useSignUp();
  return (
    <AuthForm
      withName
      submitLabel="Đăng ký"
      busy={signUp.isPending}
      error={signUp.error ? 'Chưa đăng ký được, bạn kiểm tra email và mật khẩu (tối thiểu 6 ký tự) nhé.' : null}
      onSubmit={(v) => signUp.mutate(v)}
    />
  );
}
