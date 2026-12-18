import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { components } from '@/data/schema';
import { useCursorPages } from '@/data/useCursorPages';
import { useDemo, useUid } from '@/features/auth/AuthProvider';
import { putImage, type UploadImage } from '@/shared/lib/imageUpload';
import { api, ifMatch, unwrap } from '@/data/api';
import { useIdempotencyKey } from '@/shared/lib/idempotency';

type Schemas = components['schemas'];
export type ExpenseFormValues = Schemas['CreateExpenseRequest'];

function useRefreshExpense(groupId: string, expenseId?: string) {
  const client = useQueryClient();
  const uid = useUid();
  return () => {
    if (expenseId) void client.invalidateQueries({ queryKey: ['group', groupId, uid, 'history', expenseId] });
    void client.invalidateQueries({ queryKey: ['group', groupId, uid, 'balances'] });
    void client.invalidateQueries({ queryKey: ['me', 'summary', uid], refetchType: 'none' });
  };
}

/**
 * S12 Lưu khoản chi. Thành công → đóng màn; danh sách tự cập nhật qua listener,
 * số dư cập nhật sau 1–3 giây ("Đang cập nhật số dư…").
 */
export function useCreateExpense(groupId: string) {
  const key = useIdempotencyKey();
  const refresh = useRefreshExpense(groupId);
  return useMutation({
    mutationFn: (body: ExpenseFormValues) =>
      unwrap(
        api.POST('/v1/groups/{groupId}/expenses', {
          params: { path: { groupId }, header: { 'Idempotency-Key': key.current(JSON.stringify(body)) } },
          body,
        }),
      ),
    onSuccess: () => { key.reset(); refresh(); },
  });
}

/** Sửa: gửi If-Match = version đang mở; gặp VERSION_MISMATCH (412) → báo và nạp lại form */
export function useUpdateExpense(groupId: string, expenseId: string) {
  const refresh = useRefreshExpense(groupId, expenseId);
  return useMutation({
    onSuccess: refresh,
    mutationFn: ({ version, ...body }: ExpenseFormValues & { version: number }) =>
      unwrap(
        api.PUT('/v1/groups/{groupId}/expenses/{expenseId}', {
          params: { path: { groupId, expenseId }, header: { 'If-Match': ifMatch(version) } },
          body,
        }),
      ),
  });
}

export function useDeleteExpense(groupId: string, expenseId: string) {
  const refresh = useRefreshExpense(groupId, expenseId);
  return useMutation({
    onSuccess: refresh,
    mutationFn: (version: number) =>
      unwrap(
        api.DELETE('/v1/groups/{groupId}/expenses/{expenseId}', {
          params: { path: { groupId, expenseId }, header: { 'If-Match': ifMatch(version) } },
        }),
      ),
  });
}

export function useUploadReceipt(groupId: string) {
  return useMutation({
    mutationFn: async ({ uri, contentType, sizeBytes }: UploadImage) => {
      const { uploadUrl, receiptPath } = await unwrap(
        api.POST('/v1/groups/{groupId}/receipts:upload-url', {
          params: { path: { groupId } },
          body: { contentType, sizeBytes },
        }),
      );
      await putImage(uploadUrl, uri, contentType);
      return receiptPath;
    },
  });
}

export function usePreviewExpense(groupId: string) {
  return useMutation({
    mutationFn: (body: Schemas['PreviewExpenseRequest']) =>
      unwrap(api.POST('/v1/groups/{groupId}/expenses:preview', { params: { path: { groupId } }, body })),
  });
}

export function useExpenseHistory(groupId: string, expenseId: string, enabled = true) {
  const uid = useUid();
  const demo = useDemo();
  return useCursorPages(['group', groupId, uid, 'history', expenseId], enabled && !!groupId && !!expenseId && !demo,
    (query, signal) => unwrap(api.GET('/v1/groups/{groupId}/expenses/{expenseId}/history', {
      params: { path: { groupId, expenseId }, query }, signal,
    })),
  );
}

export function receiptFileName(groupId: string, receiptPath?: string | null) {
  const parts = receiptPath?.split('/');
  const file = parts?.[2];
  if (parts?.length !== 3 || parts[0] !== 'receipts' || parts[1] !== groupId || !file) return undefined;
  return /^[0-9A-Z]{26}\.(jpg|png|heic)$/.test(file) ? file : undefined;
}

export function useReceiptDownloadUrl(groupId: string, receiptPath?: string | null) {
  const receiptId = receiptFileName(groupId, receiptPath);
  const uid = useUid();
  const demo = useDemo();
  return useQuery({
    queryKey: ['group', groupId, uid, 'receipt', receiptId],
    enabled: !!groupId && !!receiptId && !demo,
    gcTime: 0,
    staleTime: 0,
    queryFn: ({ signal }) => {
      if (!receiptId) throw new Error('Đường dẫn hóa đơn không hợp lệ.');
      return unwrap(api.GET('/v1/groups/{groupId}/receipts/{receiptId}:download-url', {
        params: { path: { groupId, receiptId } }, signal,
      }));
    },
  });
}
