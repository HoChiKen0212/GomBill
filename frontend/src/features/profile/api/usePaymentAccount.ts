import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, unwrap } from '@/data/api';
import type { components } from '@/data/schema';

function selectTransferBanks(data: components['schemas']['BankList']) {
  const seen = new Set<string>();
  const items = data.items.filter(({ bin, transferSupported }) => {
    if (!transferSupported || seen.has(bin)) return false;
    seen.add(bin);
    return true;
  });
  return { ...data, items };
}

/** S04: danh sách ngân hàng VietQR (BE cache 24h) — cache lâu ở client */
export function useBanks() {
  return useQuery({
    queryKey: ['banks'],
    queryFn: () => unwrap(api.GET('/v1/banks')),
    select: selectTransferBanks,
    staleTime: 24 * 60 * 60 * 1000,
  });
}

/** Sau khi lưu, `useMe()` tự nhận bản mới qua listener — không cần cập nhật cache tay. */
export function usePutPaymentAccount() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: components['schemas']['PaymentAccountInput']) =>
      unwrap(api.PUT('/v1/me/payment-account', { body })),
    onSuccess: () => { void client.invalidateQueries({ queryKey: ['profile'] }); },
  });
}

export function useDeletePaymentAccount() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => unwrap(api.DELETE('/v1/me/payment-account')),
    onSuccess: () => { void client.invalidateQueries({ queryKey: ['profile'] }); },
  });
}
