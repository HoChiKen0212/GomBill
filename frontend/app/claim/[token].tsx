import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { useAuth } from '@/features/auth/AuthProvider';
import { useAcceptClaim } from '@/features/groups/api/useGroupCommands';
import { savePendingLink } from '@/features/auth/pendingLink';
import { ApiError } from '@/shared/lib/errors';
import { ErrorState, LoadingState } from '@/shared/ui/States';

/** S20 · US-05 — https://gombill.app/claim/{token} → POST /v1/guest-claims:accept */
export default function ClaimRoute() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const { state } = useAuth();
  const accept = useAcceptClaim();
  const signedIn = state.status === 'signed-in';

  useEffect(() => {
    if (state.status === 'signed-out') void savePendingLink(`/claim/${token}`);
    if (signedIn && accept.isIdle) {
      accept.mutate(token, {
        onSuccess: (group) => router.replace({ pathname: '/groups/[groupId]', params: { groupId: group.groupId } }),
      });
    }
  }, [state.status, signedIn, token, accept]);

  if (state.status === 'signed-out') return <Redirect href="/sign-in" />;
  // CLAIM_LINK_INVALID / ALREADY_MEMBER có câu riêng ở i18n/vi.ts
  if (accept.error instanceof ApiError) return <ErrorState message={accept.error.userMessage()} />;
  return <LoadingState />;
}
