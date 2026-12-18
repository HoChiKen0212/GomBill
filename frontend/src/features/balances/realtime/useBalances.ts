import { useMemo } from 'react';
import { refs } from '@/data/refs';
import { useLiveDoc } from '@/data/realtime';
import { deriveBalanceView } from '../lib/derive';
import { useDemo } from '@/features/auth/AuthProvider';
import { useGroupBalances } from '../api/useBalanceCommands';
import { isPermissionDenied } from '@/shared/lib/errors';

/** S10 Tab Công nợ: ledger-db/balances/{groupId} + các hành động suy ra cho "tôi" */
export function useBalances(groupId: string, myMemberId: string | null) {
  const demo = useDemo();
  const state = useLiveDoc(
    refs.balances(groupId), [groupId], demo ? demo.find(groupId)?.balances ?? null : undefined,
  );
  const needsRest = !!state.error && !isPermissionDenied(state.error);
  const rest = useGroupBalances(groupId, needsRest);
  const data = needsRest ? rest.data : state.data;
  const view = useMemo(
    () => (data && myMemberId ? deriveBalanceView(data, myMemberId) : undefined),
    [data, myMemberId],
  );
  return { view, data, loading: needsRest ? rest.isLoading : state.loading, error: needsRest ? rest.error : state.error };
}
