import { useEffect, useMemo } from 'react';
import { limit, orderBy, query } from 'firebase/firestore';
import { refs } from '@/data/refs';
import { useLiveDoc, useLiveQuery } from '@/data/realtime';
import { deriveBalanceView, isBalanceStale } from '../lib/derive';
import { useDemo } from '@/features/auth/AuthProvider';
import { useGroupBalances } from '../api/useBalanceCommands';
import { isPermissionDenied } from '@/shared/lib/errors';

/** S10 Tab Công nợ: ledger-db/balances/{groupId} + các hành động suy ra cho "tôi" */
export function useBalances(groupId: string, myMemberId: string | null) {
  const demo = useDemo();
  const state = useLiveDoc(
    refs.balances(groupId), [groupId], demo ? demo.find(groupId)?.balances ?? null : undefined,
  );
  const latest = useLiveQuery(
    query(refs.expenses(groupId), orderBy('updatedAt', 'desc'), limit(1)),
    [groupId],
    demo ? [] : undefined,
  );
  const needsRest = !!state.error && !isPermissionDenied(state.error);
  const rest = useGroupBalances(groupId, needsRest);
  const data = needsRest ? rest.data : state.data;
  const updatedAt = latest.data?.[0]?.updatedAt;
  const updating = isBalanceStale(updatedAt, data);
  const { refetch } = rest;
  useEffect(() => {
    if (!needsRest || !updating) return;
    const timers = [1500, 5000].map(delay => setTimeout(() => void refetch({ cancelRefetch: false }), delay));
    return () => timers.forEach(clearTimeout);
  }, [needsRest, updating, updatedAt, groupId, refetch]);
  const view = useMemo(
    () => (data && myMemberId ? deriveBalanceView(data, myMemberId) : undefined),
    [data, myMemberId],
  );
  return {
    view, data, updating,
    loading: needsRest ? rest.isLoading : state.loading,
    error: needsRest ? rest.error : state.error,
  };
}
