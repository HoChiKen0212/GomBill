import { useMutation, useQuery } from '@tanstack/react-query';
import { api, unwrap } from '@/data/api';
import { useDemo } from '@/features/auth/AuthProvider';

/** Thẻ tổng quan Dashboard (REST, refetch khi quay lại màn hình) */
export function useSummary() {
  const demo = useDemo();
  return useQuery({
    queryKey: demo ? ['demo', 'summary'] : ['me', 'summary'],
    enabled: !demo,
    initialData: demo?.summary,
    queryFn: () => unwrap(api.GET('/v1/me/summary')),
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
