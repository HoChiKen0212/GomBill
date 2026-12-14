import { useMutation, useQuery } from '@tanstack/react-query';
import { api, unwrap } from '@/data/api';

/** S04: danh sách ngân hàng VietQR (BE cache 24h) — cache lâu ở client */
export function useBanks() {
  return useQuery({
    queryKey: ['banks'],
    queryFn: () => unwrap(api.GET('/v1/banks')),
    staleTime: 24 * 60 * 60 * 1000,
  });
}

/** Sau khi lưu, `useMe()` tự nhận bản mới qua listener — không cần cập nhật cache tay. */
export function usePutPaymentAccount() {
  return useMutation({
    mutationFn: (body: { bankBin: string; accountNumber: string; accountName: string }) =>
      unwrap(api.PUT('/v1/me/payment-account', { body })),
  });
}
