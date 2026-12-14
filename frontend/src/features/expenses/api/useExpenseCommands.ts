import { useMutation } from '@tanstack/react-query';
import type { SplitInput } from '@gombill/domain-core';
import { api, ifMatch, unwrap } from '@/data/api';
import { useIdempotencyKey } from '@/shared/lib/idempotency';

export interface ExpenseFormValues {
  title: string;
  totalAmount: number;
  paidBy: string;
  expenseDate: string;
  receiptPath?: string | null;
  note?: string | null;
  split: SplitInput;
}

/**
 * S12 Lưu khoản chi. Thành công → đóng màn; danh sách tự cập nhật qua listener,
 * số dư cập nhật sau 1–3 giây ("Đang cập nhật số dư…").
 */
export function useCreateExpense(groupId: string) {
  const key = useIdempotencyKey();
  return useMutation({
    mutationFn: (body: ExpenseFormValues) =>
      unwrap(
        api.POST('/v1/groups/{groupId}/expenses', {
          params: { path: { groupId }, header: { 'Idempotency-Key': key.current() } },
          body,
        }),
      ),
    onSuccess: key.reset,
  });
}

/** Sửa: gửi If-Match = version đang mở; gặp VERSION_MISMATCH (412) → báo và nạp lại form */
export function useUpdateExpense(groupId: string, expenseId: string) {
  return useMutation({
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
  return useMutation({
    mutationFn: (version: number) =>
      unwrap(
        api.DELETE('/v1/groups/{groupId}/expenses/{expenseId}', {
          params: { path: { groupId, expenseId }, header: { 'If-Match': ifMatch(version) } },
        }),
      ),
  });
}

/**
 * Ảnh hóa đơn (docs/04 mục 5): nén trên máy → xin signed URL → PUT ảnh → trả `receiptPath`
 * để gửi kèm khi tạo khoản chi.
 */
export function useUploadReceipt(groupId: string) {
  return useMutation({
    mutationFn: async ({ uri, contentType, sizeBytes }: { uri: string; contentType: 'image/jpeg' | 'image/png'; sizeBytes: number }) => {
      const { uploadUrl, receiptPath } = await unwrap(
        api.POST('/v1/groups/{groupId}/receipts:upload-url', {
          params: { path: { groupId } },
          body: { contentType, sizeBytes },
        }),
      );
      const file = await fetch(uri).then((r) => r.blob());
      const put = await fetch(uploadUrl, { method: 'PUT', headers: { 'Content-Type': contentType }, body: file });
      if (!put.ok) throw new Error(`Upload failed: ${put.status}`);
      return receiptPath;
    },
  });
}
