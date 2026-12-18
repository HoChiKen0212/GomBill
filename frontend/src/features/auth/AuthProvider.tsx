import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { onAuthStateChanged, signOut as firebaseSignOut, type User } from 'firebase/auth';
import { useQueryClient } from '@tanstack/react-query';
import { auth } from '@/data/firebase';
import { api, unwrap } from '@/data/api';
import { unregisterThisDevice } from '@/features/notifications/api/useRegisterDevice';
import { env } from '@/shared/config/env';
import { createLocalDemo, demoEmail, demoPassword } from './localDemo';

/**
 * Khởi động & xác thực (FE-01 mục 4):
 * đăng nhập Firebase → POST /v1/me:bootstrap (idempotent) → app biết `users/{uid}` đã có.
 * Màn hình chọn đi đâu tiếp (bank setup / dashboard) dựa trên `useMe()`.
 */
type AuthState =
  | { status: 'loading' }
  | { status: 'signed-out' }
  | { status: 'demo'; data: ReturnType<typeof createLocalDemo> }
  | { status: 'signed-in'; user: User; bootstrapped: boolean };

interface AuthContextValue {
  state: AuthState;
  tryLocalDemo: (email: string, password: string) => boolean;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading' });
  const queryClient = useQueryClient();

  useEffect(
    () =>
      onAuthStateChanged(auth, async (user) => {
        if (!user) return setState({ status: 'signed-out' });
        setState({ status: 'signed-in', user, bootstrapped: false });
        try {
          await unwrap(
            api.POST('/v1/me:bootstrap', { body: { fullName: user.displayName ?? user.email ?? 'Bạn mới' } }),
          );
        } finally {
          // Lỗi bootstrap không chặn app: lần mở sau sẽ gọi lại (endpoint idempotent).
          setState({ status: 'signed-in', user, bootstrapped: true });
        }
      }),
    [],
  );

  const tryLocalDemo = (email: string, password: string) => {
    if (!isLocalDemoEmail(email)) return false;
    if (!__DEV__ || state.status !== 'signed-out' || auth.currentUser || password !== demoPassword) {
      throw new Error('Không thể đăng nhập tài khoản mẫu.');
    }
    setState({ status: 'demo', data: createLocalDemo() });
    return true;
  };

  const signOut = async () => {
    if (state.status === 'demo') {
      queryClient.clear();
      setState({ status: 'signed-out' });
      return;
    }
    // Thứ tự theo FE-01 mục 4: gỡ thiết bị → đóng listener (unmount) → xóa cache → signOut
    await unregisterThisDevice().catch(() => undefined);
    queryClient.clear();
    await firebaseSignOut(auth);
  };

  return <AuthContext.Provider value={{ state, tryLocalDemo, signOut }}>{children}</AuthContext.Provider>;
}

export function isLocalDemoEmail(email: string) {
  return (
    __DEV__ &&
    !env.useEmulators &&
    env.firebase.projectId === 'demo-gombill' &&
    env.firebase.apiKey === 'demo-key' &&
    email.trim().toLowerCase() === demoEmail
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth phải nằm trong <AuthProvider>');
  return ctx;
}

/** uid hiện tại; chỉ dùng trong màn hình đã qua auth gate */
export function useUid(): string {
  const { state } = useAuth();
  if (state.status === 'demo') return state.data.me.uid;
  if (state.status !== 'signed-in') throw new Error('Chưa đăng nhập');
  return state.user.uid;
}

export function useDemo() {
  const { state } = useAuth();
  return state.status === 'demo' ? state.data : undefined;
}
