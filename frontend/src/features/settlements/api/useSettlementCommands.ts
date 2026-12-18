import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, unwrap } from '@/data/api';
import { useCursorPages } from '@/data/useCursorPages';
import { useDemo, useUid } from '@/features/auth/AuthProvider';
import type { components } from '@/data/schema';
import { useIdempotencyKey } from '@/shared/lib/idempotency';

export function useSettlementHistory(groupId: string, enabled = true) {
  const uid = useUid();
  const demo = useDemo();
  return useCursorPages(['group', groupId, uid, 'settlements'], enabled && !!groupId && !demo, (query, signal) =>
    unwrap(api.GET('/v1/groups/{groupId}/settlements', { params: { path: { groupId }, query }, signal })),
  );
}

function useRefreshLedger(groupId: string) {
  const client = useQueryClient();
  const uid = useUid();
  return () => {
    void client.invalidateQueries({ queryKey: ['group', groupId, uid, 'settlements'] });
    void client.invalidateQueries({ queryKey: ['group', groupId, uid, 'balances'] });
    void client.invalidateQueries({ queryKey: ['me', 'summary', uid] });
  };
}

/**
 * S14 Modal VietQR: BE sinh `paymentRef`, ảnh QR (img.vietqr.io) và `paymentToken` (ký HMAC).
 * Không cache lâu — token có hạn (`expiresAt`).
 */
export function usePaymentQr(groupId: string, toMemberId: string, amount: number) {
  return useQuery({
    queryKey: ['payment-qr', groupId, toMemberId, amount],
    queryFn: () =>
      unwrap(
        api.GET('/v1/groups/{groupId}/payment-qr', {
          params: { path: { groupId }, query: { to: toMemberId, amount } },
        }),
      ),
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
}

/** "Tôi đã chuyển khoản" → tất toán PENDING. Gửi lại cùng token là an toàn (BE trả bản cũ). */
export function useCreateSettlement(groupId: string) {
  const refresh = useRefreshLedger(groupId);
  return useMutation({
    onSuccess: refresh,
    mutationFn: (paymentToken: string) =>
      unwrap(api.POST('/v1/groups/{groupId}/settlements', { params: { path: { groupId } }, body: { paymentToken } })),
  });
}

/** S15 Ghi nhận tiền mặt / thanh toán có khách (BR-12) */
export function useRecordSettlement(groupId: string) {
  const key = useIdempotencyKey();
  const refresh = useRefreshLedger(groupId);
  return useMutation({
    mutationFn: (body: components['schemas']['RecordSettlementRequest']) =>
      unwrap(
        api.POST('/v1/groups/{groupId}/settlements:record', {
          params: { path: { groupId }, header: { 'Idempotency-Key': key.current(JSON.stringify(body)) } },
          body,
        }),
      ),
    onSuccess: () => { key.reset(); refresh(); },
  });
}

/** S16: chủ nợ xác nhận / báo chưa nhận; người nợ hủy */
export function useSettlementTransitions(groupId: string, settlementId: string) {
  const path = { groupId, settlementId };
  const refresh = useRefreshLedger(groupId);
  return {
    confirm: useMutation({
      onSuccess: refresh,
      mutationFn: () =>
        unwrap(api.POST('/v1/groups/{groupId}/settlements/{settlementId}:confirm', { params: { path } })),
    }),
    reject: useMutation({
      onSuccess: refresh,
      mutationFn: (reason: string) =>
        unwrap(
          api.POST('/v1/groups/{groupId}/settlements/{settlementId}:reject', { params: { path }, body: { reason } }),
        ),
    }),
    cancel: useMutation({
      onSuccess: refresh,
      mutationFn: () =>
        unwrap(api.POST('/v1/groups/{groupId}/settlements/{settlementId}:cancel', { params: { path } })),
    }),
  };
}
