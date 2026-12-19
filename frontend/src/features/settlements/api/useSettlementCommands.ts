import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, unwrap } from '@/data/api';
import { useCursorPages } from '@/data/useCursorPages';
import { useDemo, useUid } from '@/features/auth/AuthProvider';
import type { components } from '@/data/schema';
import { useIdempotencyKey } from '@/shared/lib/idempotency';
import { putImage, type UploadImage } from '@/shared/lib/imageUpload';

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

/**
 * "Tôi đã chuyển khoản" → tất toán PENDING. Gửi lại cùng token là an toàn (BE trả bản cũ).
 * Truyền `{ paymentToken, proofPath }` để kèm ảnh chụp màn hình chuyển khoản (tải lên trước bằng
 * useUploadSettlementProof); truyền chuỗi token như cũ nếu không có ảnh.
 */
export function useCreateSettlement(groupId: string) {
  const refresh = useRefreshLedger(groupId);
  return useMutation({
    onSuccess: refresh,
    mutationFn: (input: string | components['schemas']['CreateSettlementRequest']) =>
      unwrap(
        api.POST('/v1/groups/{groupId}/settlements', {
          params: { path: { groupId } },
          body: typeof input === 'string' ? { paymentToken: input } : input,
        }),
      ),
  });
}

/** Tải ảnh chụp màn hình chuyển khoản thành công lên Storage → trả `proofPath` để gửi kèm tất toán. */
export function useUploadSettlementProof(groupId: string) {
  return useMutation({
    mutationFn: async ({ uri, contentType, sizeBytes }: UploadImage) => {
      const { uploadUrl, proofPath } = await unwrap(
        api.POST('/v1/groups/{groupId}/settlement-proofs:upload-url', {
          params: { path: { groupId } },
          body: { contentType, sizeBytes },
        }),
      );
      await putImage(uploadUrl, uri, contentType);
      return proofPath;
    },
  });
}

/**
 * URL xem ảnh chuyển khoản (sống 10 phút). Chỉ người nợ, chủ nợ, Admin xem được;
 * bật khi tất toán có `proofPath`.
 */
export function useSettlementProofUrl(groupId: string, settlementId: string, enabled = true) {
  const uid = useUid();
  const demo = useDemo();
  return useQuery({
    queryKey: ['group', groupId, uid, 'settlement-proof', settlementId],
    enabled: enabled && !!groupId && !!settlementId && !demo,
    gcTime: 0,
    staleTime: 0,
    queryFn: ({ signal }) =>
      unwrap(
        api.GET('/v1/groups/{groupId}/settlements/{settlementId}/proof:download-url', {
          params: { path: { groupId, settlementId } },
          signal,
        }),
      ),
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
