import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signOut as firebaseSignOut,
  updateProfile,
  type User,
} from 'firebase/auth';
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

type AuthState =
  | { status: 'loading' }
  | { status: 'signed-out' }
  | { status: 'demo'; data: ReturnType<typeof createLocalDemo> }
  | { status: 'signed-in'; user: User; bootstrapped: boolean; bootstrapError?: unknown };

type Registration = { fullName: string; email: string; password: string };

interface AuthContextValue {
  state: AuthState;
  register: (input: Registration) => Promise<void>;
  needsBankSetup: boolean;
  finishBankSetup: () => void;
  bootstrapError: unknown;
  retryBootstrap: () => void;
  tryLocalDemo: (email: string, password: string) => boolean;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading' });
  const registration = useRef<Pick<Registration, 'email' | 'fullName'> | null>(null);
  const retryBootstrapRef = useRef<() => void>(() => {});
  const [setupUser, setSetupUser] = useState<User | null>(null);
  const queryClient = useQueryClient();
  const { mutateAsync: bootstrap } = useBootstrapMe();

  const register = async ({ email, password, fullName }: Registration) => {
    const profile = { email: email.trim().toLowerCase(), fullName: fullName.trim() };
    registration.current = profile;
    try {
      const { user } = await createUserWithEmailAndPassword(auth, email.trim(), password);
      await updateProfile(user, { displayName: profile.fullName });
    } catch (error) {
      if (registration.current === profile) registration.current = null;
      throw error;
    }
  };

  useEffect(() => {
    let active = true;
    let restoring = true;
    let online = true;
    let waiting: { user: User; fullName: string } | null = null;
    let failed: { user: User; fullName: string } | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let retries = 0;

    function retryWaiting() {
      if (online && waiting) {
        const target = waiting;
        setState({ status: 'signed-in', user: target.user, bootstrapped: false });
        void initializeProfile(target.user, target.fullName);
      }
    }

    async function initializeProfile(user: User, fullName: string) {
      clearTimeout(timer);
      waiting = null;
      failed = null;
      if (!active || auth.currentUser !== user) return;
      try {
        await bootstrap({ fullName });
        if (active && auth.currentUser === user) {
          setState({ status: 'signed-in', user, bootstrapped: true });
        }
      } catch (error) {
        if (!active || auth.currentUser !== user) return;
        const retryable = error instanceof ApiError && (error.code === 'NETWORK' || error.status >= 500);
        if (!retryable) {
          failed = { user, fullName };
          setState({ status: 'signed-in', user, bootstrapped: false, bootstrapError: error });
          return;
        }
        waiting = { user, fullName };
        if (online && retries < 3) {
          timer = setTimeout(retryWaiting, 1000 * 2 ** retries);
          retries += 1;
        } else {
          failed = { user, fullName };
          setState({ status: 'signed-in', user, bootstrapped: false, bootstrapError: error });
        }
      }
    }

    retryBootstrapRef.current = () => {
      const target = failed ?? waiting;
      if (!active || !target || auth.currentUser !== target.user) return;
      retries = 0;
      setState({ status: 'signed-in', user: target.user, bootstrapped: false });
      void initializeProfile(target.user, target.fullName);
    };

    const stopNetwork = NetInfo.addEventListener(({ isConnected, isInternetReachable }) => {
      const wasOnline = online;
      online = isConnected !== false && isInternetReachable !== false;
      if (!wasOnline && online) {
        retries = 0;
        retryWaiting();
      }
    });
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      clearTimeout(timer);
      waiting = null;
      failed = null;
      retries = 0;
      const restored = restoring;
      restoring = false;
      if (!user) {
        setSetupUser(null);
        queryClient.clear();
        setState({ status: 'signed-out' });
        return;
      }
      if (restored) await sessionToken(user, true).catch(() => undefined);
      if (!active || auth.currentUser !== user) return;
      const profile = registration.current;
      registration.current = null;
      const isNew = profile && profile.email === user.email?.toLowerCase();
      if (isNew) setSetupUser(user);
      setState({ status: 'signed-in', user, bootstrapped: false });
      await initializeProfile(user, isNew ? profile.fullName : user.displayName || user.email || 'Bạn mới');
    });
    const subscription = AppState.addEventListener('change', (next) => {
      const user = auth.currentUser;
      if (next === 'active' && user) {
        void sessionToken(user, true).then((token) => {
          if (token && waiting?.user === user) retryWaiting();
        }).catch(() => undefined);
      }
    });
    return () => {
      active = false;
      clearTimeout(timer);
      retryBootstrapRef.current = () => {};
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
    await unregisterThisDevice().catch(() => undefined);
    queryClient.clear();
    await firebaseSignOut(auth);
  };

  const needsBankSetup = state.status === 'signed-in' && setupUser === state.user;
  const finishBankSetup = () => setSetupUser(null);
  const bootstrapError = state.status === 'signed-in' ? state.bootstrapError : undefined;
  const retryBootstrap = () => retryBootstrapRef.current();
  return (
    <AuthContext.Provider
      value={{ state, register, needsBankSetup, finishBankSetup, bootstrapError, retryBootstrap, tryLocalDemo, signOut }}
    >
      {children}
    </AuthContext.Provider>
  );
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
