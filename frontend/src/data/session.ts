import type { User } from 'firebase/auth';
import { auth } from './firebase';

const invalidSessionCodes = new Set([
  'auth/invalid-refresh-token',
  'auth/invalid-user-token',
  'auth/user-token-expired',
  'auth/id-token-expired',
  'auth/id-token-revoked',
  'auth/user-disabled',
  'auth/user-not-found',
]);

const signingOut = new WeakMap<User, Promise<void>>();
const refreshing = new WeakMap<User, Promise<string>>();

function readToken(user: User, forceRefresh: boolean) {
  const pending = refreshing.get(user);
  if (pending) return pending;
  if (!forceRefresh) return user.getIdToken(false);
  const refresh = user.getIdToken(true).finally(() => refreshing.delete(user));
  refreshing.set(user, refresh);
  return refresh;
}

export async function endSession(user: User) {
  if (auth.currentUser !== user) return;
  let pending = signingOut.get(user);
  if (!pending) {
    pending = auth.signOut().finally(() => signingOut.delete(user));
    signingOut.set(user, pending);
  }
  await pending;
}

export async function sessionToken(user: User, forceRefresh: boolean): Promise<string | null> {
  if (auth.currentUser !== user || signingOut.has(user)) return null;
  try {
    const token = await readToken(user, forceRefresh);
    return auth.currentUser === user && !signingOut.has(user) ? token : null;
  } catch (error) {
    const code = (error as { code?: string } | null)?.code;
    if (!code || !invalidSessionCodes.has(code)) throw error;
    await endSession(user);
    return null;
  }
}
