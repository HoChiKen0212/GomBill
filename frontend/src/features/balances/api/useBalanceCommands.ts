import { useMutation, useQuery } from '@tanstack/react-query';
import { api, unwrap } from '@/data/api';

/** Thẻ tổng quan Dashboard (REST, refetch khi quay lại màn hình) */
export function useSummary() {
  return useQuery({
    queryKey: ['me', 'summary'],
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
