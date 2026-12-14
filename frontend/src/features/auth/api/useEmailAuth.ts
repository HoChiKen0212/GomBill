import { useMutation } from '@tanstack/react-query';
import {
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  updateProfile,
} from 'firebase/auth';
import { auth } from '@/data/firebase';

/** S01–S03: đăng nhập/đăng ký/quên mật khẩu chạy thẳng với Firebase Auth (không qua API). */
export function useSignIn() {
  return useMutation({
    mutationFn: ({ email, password }: { email: string; password: string }) =>
      signInWithEmailAndPassword(auth, email.trim(), password),
  });
}

export function useSignUp() {
  return useMutation({
    mutationFn: async ({ fullName, email, password }: { fullName: string; email: string; password: string }) => {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      // AuthProvider gọi me:bootstrap với displayName này
      await updateProfile(cred.user, { displayName: fullName.trim() });
      return cred;
    },
  });
}

export function useResetPassword() {
  return useMutation({ mutationFn: (email: string) => sendPasswordResetEmail(auth, email.trim()) });
}
