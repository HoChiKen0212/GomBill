import { useMutation, useQuery } from '@tanstack/react-query';
import { api, unwrap } from '@/data/api';
import { useDemo, useUid } from '@/features/auth/AuthProvider';

export function useGroupBalances(groupId: string, enabled = true) {
  const uid = useUid();
  const demo = useDemo();
  return useQuery({
    queryKey: ['group', groupId, uid, 'balances'],
    enabled: enabled && !!groupId && !demo,
    queryFn: ({ signal }) => unwrap(api.GET('/v1/groups/{groupId}/balances', {
      params: { path: { groupId } }, signal,
    })),
  });
}

/** Thẻ tổng quan Dashboard (REST, refetch khi quay lại màn hình) */
export function useSummary() {
  const demo = useDemo();
  const uid = useUid();
  return useQuery({
    queryKey: demo ? ['demo', 'summary'] : ['me', 'summary', uid],
    enabled: !demo,
    initialData: demo?.summary,
    queryFn: ({ signal }) => unwrap(api.GET('/v1/me/summary', { signal })),
    refetchOnWindowFocus: true,
  });
}

/** Nhắc nợ thủ công (BR-15). RATE_LIMITED → `error.retryAfterSeconds` để hiện "Thử lại sau X giờ". */
export function useSendReminder(groupId: string) {
  return useMutation({
    mutationFn: (toMemberId: string) =>
      unwrap(api.POST('/v1/groups/{groupId}/reminders', { params: { path: { groupId } }, body: { toMemberId } })),
  });
}
