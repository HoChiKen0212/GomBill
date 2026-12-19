import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { onAuthStateChanged, signOut as firebaseSignOut, type User } from 'firebase/auth';
import { useQueryClient } from '@tanstack/react-query';
import NetInfo from '@react-native-community/netinfo';
import { AppState } from 'react-native';
import { auth } from '@/data/firebase';
import { sessionToken } from '@/data/session';
import { useBootstrapMe } from './api/useBootstrapMe';
import { unregisterThisDevice } from '@/features/notifications/api/useRegisterDevice';
import { env } from '@/shared/config/env';
import { ApiError } from '@/shared/lib/errors';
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
  const { mutateAsync: bootstrap } = useBootstrapMe();

  useEffect(() => {
    let active = true;
    let restoring = true;
    let online = true;
    let waiting: User | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let retries = 0;

    function retryBootstrap() {
      if (online && waiting) void initializeProfile(waiting);
    }

    async function initializeProfile(user: User) {
      clearTimeout(timer);
      waiting = null;
      if (!active || auth.currentUser !== user) return;
      try {
        await bootstrap({ fullName: user.displayName || user.email || 'Bạn mới' });
        if (active && auth.currentUser === user) {
          setState({ status: 'signed-in', user, bootstrapped: true });
        }
      } catch (error) {
        if (!active || auth.currentUser !== user) return;
        if (!(error instanceof ApiError) || (error.code !== 'NETWORK' && error.status < 500)) return;
        waiting = user;
        if (online && retries < 3) {
          timer = setTimeout(retryBootstrap, 1000 * 2 ** retries);
          retries += 1;
        }
      }
    }

    const stopNetwork = NetInfo.addEventListener(({ isConnected, isInternetReachable }) => {
      const wasOnline = online;
      online = isConnected !== false && isInternetReachable !== false;
      if (!wasOnline && online) {
        retries = 0;
        retryBootstrap();
      }
    });
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      clearTimeout(timer);
      waiting = null;
      retries = 0;
      const restored = restoring;
      restoring = false;
      if (!user) {
        queryClient.clear();
        setState({ status: 'signed-out' });
        return;
      }
      if (restored) await sessionToken(user, true).catch(() => undefined);
      if (!active || auth.currentUser !== user) return;
      setState({ status: 'signed-in', user, bootstrapped: false });
      await initializeProfile(user);
    });
    const subscription = AppState.addEventListener('change', (next) => {
      const user = auth.currentUser;
      if (next === 'active' && user) {
        void sessionToken(user, true).then((token) => {
          if (token && waiting === user) retryBootstrap();
        }).catch(() => undefined);
      }
    });
    return () => {
      active = false;
      clearTimeout(timer);
      stopNetwork();
      unsubscribe();
      subscription.remove();
    };
  }, [bootstrap, queryClient]);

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
