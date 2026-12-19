import { useSignIn } from '@/features/auth/api/useEmailAuth';
import { AuthForm } from '@/features/auth/components/AuthForm';
import { authErrorMessage } from '@/features/auth/lib/authErrorMessage';
export default function SignInRoute() {
  const signIn = useSignIn();
  return (
    <AuthForm
      submitLabel="Đăng nhập"
      busy={signIn.isPending}
      error={signIn.error ? authErrorMessage(signIn.error, 'sign-in') : null}
      onSubmit={({ email, password }) => signIn.mutate({ email, password })}
    />
  );
}
