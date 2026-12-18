import { useMemo } from 'react';
import { refs } from '@/data/refs';
import { useLiveDoc } from '@/data/realtime';
import { deriveBalanceView } from '../lib/derive';
import { useDemo } from '@/features/auth/AuthProvider';

/** S10 Tab Công nợ: ledger-db/balances/{groupId} + các hành động suy ra cho "tôi" */
export function useBalances(groupId: string, myMemberId: string | null) {
  const demo = useDemo();
  const state = useLiveDoc(
    refs.balances(groupId), [groupId], demo ? demo.find(groupId)?.balances ?? null : undefined,
  );
  const view = useMemo(
    () => (state.data && myMemberId ? deriveBalanceView(state.data, myMemberId) : undefined),
    [state.data, myMemberId],
  );
  return { ...state, view };
}
