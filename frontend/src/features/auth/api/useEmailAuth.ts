import { useMutation } from '@tanstack/react-query';
import { sendPasswordResetEmail, signInWithEmailAndPassword } from 'firebase/auth';
import { auth } from '@/data/firebase';
import { useAuth } from '../AuthProvider';

export function useSignIn() {
  const { tryLocalDemo } = useAuth();
  return useMutation({
    networkMode: 'always',
    mutationFn: async ({ email, password }: { email: string; password: string }) => {
      if (tryLocalDemo(email, password)) return;
      await signInWithEmailAndPassword(auth, email.trim(), password);
    },
  });
}

export function useSignUp() {
  const { register } = useAuth();
  return useMutation({ mutationFn: register });
}

export function useResetPassword() {
  return useMutation({ mutationFn: (email: string) => sendPasswordResetEmail(auth, email.trim()) });
}
