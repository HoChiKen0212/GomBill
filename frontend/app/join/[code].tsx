import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { useAuth } from '@/features/auth/AuthProvider';
import { useJoinGroup } from '@/features/groups/api/useGroupCommands';
import { savePendingLink } from '@/features/auth/pendingLink';
import { ApiError } from '@/shared/lib/errors';
import { ErrorState, LoadingState } from '@/shared/ui/States';

/** S08 · US-03 — https://gombill.app/join/{inviteCode} → POST /v1/groups:join */
export default function JoinRoute() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const { state } = useAuth();
  const join = useJoinGroup();
  const signedIn = state.status === 'signed-in';

  useEffect(() => {
    if (state.status === 'signed-out') void savePendingLink(`/join/${code}`);
    if (signedIn && join.isIdle) {
      join.mutate(code, {
        onSuccess: (group) => router.replace({ pathname: '/groups/[groupId]', params: { groupId: group.groupId } }),
      });
    }
  }, [state.status, signedIn, code, join]);

  if (state.status === 'signed-out') return <Redirect href="/sign-in" />;
  if (join.error instanceof ApiError) {
    // NOT_FOUND khi tham gia có câu riêng (FE-03 mục 5)
    const message =
      join.error.code === 'NOT_FOUND'
        ? 'Mã mời không đúng hoặc đã được đổi. Bạn hỏi lại người mời nhé.'
        : join.error.userMessage();
    return <ErrorState message={message} />;
  }
  return <LoadingState />;
}
