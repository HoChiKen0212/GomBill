import { useEffect, useState } from 'react';
import { onSnapshot, type DocumentReference, type FirestoreError, type Query } from 'firebase/firestore';
import type { WithId } from './models';
import { auth } from './firebase';
import { sessionToken } from './session';

function listenerError(report: (error: FirestoreError) => void) {
  const user = auth.currentUser;
  return (error: FirestoreError) => {
    const tokenError = error.code === 'unknown' && error.message.includes('Fetching auth token failed');
    if (user && (error.code === 'unauthenticated' || tokenError)) {
      void sessionToken(user, true).catch(() => undefined);
    }
    report(error);
  };
}

export interface LiveState<T> {
  data: T | undefined;
  loading: boolean;
  /** `permission-denied` trên dữ liệu nhóm nghĩa là người dùng đã bị xóa khỏi nhóm (FE-01 mục 3.1) */
  error: FirestoreError | undefined;
}

/**
 * Hook nền cho mọi listener: mở khi màn hình mount, đóng khi unmount.
 * Truyền `null` khi chưa đủ tham số (vd chưa có uid) — hook sẽ đứng chờ.
 */
export function useLiveDoc<T>(
  ref: DocumentReference<T> | null,
  deps: unknown[],
  preview?: WithId<T> | null,
): LiveState<WithId<T> | null> {
  const live = preview === undefined;
  const [state, setState] = useState<LiveState<WithId<T> | null>>({ data: undefined, loading: true, error: undefined });
  useEffect(() => {
    if (!live || !ref) return;
    setState((s) => ({ ...s, loading: true }));
    return onSnapshot(
      ref,
      (snap) =>
        setState({ data: snap.exists() ? { ...snap.data(), id: snap.id } : null, loading: false, error: undefined }),
      listenerError((error) => setState({ data: undefined, loading: false, error })),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, ...deps]);
  return live ? state : { data: preview, loading: false, error: undefined };
}

export function useLiveQuery<T>(
  query: Query<T> | null,
  deps: unknown[],
  preview?: WithId<T>[],
): LiveState<WithId<T>[]> {
  const live = preview === undefined;
  const [state, setState] = useState<LiveState<WithId<T>[]>>({ data: undefined, loading: true, error: undefined });
  useEffect(() => {
    if (!live || !query) return;
    setState((s) => ({ ...s, loading: true }));
    return onSnapshot(
      query,
      (snap) =>
        setState({ data: snap.docs.map((d) => ({ ...d.data(), id: d.id })), loading: false, error: undefined }),
      listenerError((error) => setState({ data: undefined, loading: false, error })),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, ...deps]);
  return live ? state : { data: preview, loading: false, error: undefined };
}
