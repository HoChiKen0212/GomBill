import { useSignUp } from '@/features/auth/api/useEmailAuth';
import { AuthForm } from '@/features/auth/components/AuthForm';
import { authErrorMessage } from '@/features/auth/lib/authErrorMessage';

/** S02 · US-01 — sau đăng ký: me:bootstrap (AuthProvider) → gợi ý thiết lập ngân hàng (S04) */
export default function SignUpRoute() {
  const signUp = useSignUp();
  return (
    <AuthForm
      withName
      submitLabel="Đăng ký"
      busy={signUp.isPending}
      error={signUp.error ? authErrorMessage(signUp.error, 'sign-up') : null}
      onSubmit={(v) => signUp.mutate(v)}
    />
  );
}
