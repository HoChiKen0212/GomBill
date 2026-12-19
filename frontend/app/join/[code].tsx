import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { useAuth } from '@/features/auth/AuthProvider';
import { useJoinGroup } from '@/features/groups/api/useGroupCommands';
import { inviteCodeHint, parseInviteCode } from '@/features/groups/lib/inviteCode';
import { savePendingLink } from '@/features/auth/pendingLink';
import { ApiError } from '@/shared/lib/errors';
import { ErrorState, LoadingState } from '@/shared/ui/States';

/** S08 · US-03 — https://gombill.app/join/{inviteCode} → POST /v1/groups:join */
export default function JoinRoute() {
  const { code: rawCode } = useLocalSearchParams<{ code: string }>();
  const code = parseInviteCode(rawCode);
  const { state } = useAuth();
  const join = useJoinGroup();
  const signedIn = state.status === 'signed-in';

  useEffect(() => {
    if (!code) return;
    if (state.status === 'signed-out') void savePendingLink(`/join/${code}`);
    if (signedIn && join.isIdle) {
      join.mutate(code, {
        onSuccess: (group) => router.replace({ pathname: '/groups/[groupId]', params: { groupId: group.groupId } }),
      });
    }
  }, [state.status, signedIn, code, join]);

  if (!code) return <ErrorState message={inviteCodeHint} />;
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
