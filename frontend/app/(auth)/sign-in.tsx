import { Link } from 'expo-router';
import { useSignIn } from '@/features/auth/api/useEmailAuth';
import { AuthForm } from '@/features/auth/components/AuthForm';

/** S01 · US-01 — đăng nhập xong, auth gate ở app/_layout.tsx tự chuyển vào (tabs) */
export default function SignInRoute() {
  const signIn = useSignIn();
  return (
    <AuthForm
      submitLabel="Đăng nhập"
      busy={signIn.isPending}
      error={signIn.error ? 'Email hoặc mật khẩu chưa đúng.' : null}
      onSubmit={({ email, password }) => signIn.mutate({ email, password })}
      footer={
        <>
          <Link href="/sign-up">Chưa có tài khoản? Đăng ký</Link>
          <Link href="/forgot-password">Quên mật khẩu</Link>
        </>
      }
    />
  );
}
