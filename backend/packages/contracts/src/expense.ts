import { z } from 'zod';
import { Id, IsoDateTime, Money, Version, paginated } from './common.js';

const MemberIds = z.array(Id).min(1).max(100);

export const SplitInputSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('EQUAL'), memberIds: MemberIds }),
  z.object({
    type: z.literal('EXACT'),
    items: z.array(z.object({ memberId: Id, amount: z.int().min(0) })).min(1).max(100),
  }),
  z.object({
    type: z.literal('PERCENT'),
    items: z.array(z.object({ memberId: Id, basisPoints: z.int().min(1).max(10_000) })).min(1).max(100),
  }),
]);
export type SplitInputDto = z.infer<typeof SplitInputSchema>;

export const SplitType = z.enum(['EQUAL', 'EXACT', 'PERCENT']);
export const SplitRow = z.object({ memberId: Id, owedAmount: z.int().min(0) });

export const ExpenseStatus = z.enum(['ACTIVE', 'DELETED']);

export const ExpenseInput = z.object({
  title: z.string().trim().min(1).max(100),
  totalAmount: Money,
  paidBy: Id,
  expenseDate: IsoDateTime,
  receiptPath: z.string().max(300).nullable().optional(),
  note: z.string().max(500).nullable().optional(),
  split: SplitInputSchema,
});
export const CreateExpenseRequest = ExpenseInput;
export type CreateExpenseRequest = z.infer<typeof CreateExpenseRequest>;
export const UpdateExpenseRequest = ExpenseInput;
export type UpdateExpenseRequest = z.infer<typeof UpdateExpenseRequest>;

export const Expense = z.object({
  expenseId: Id,
  groupId: Id,
  version: Version,
  status: ExpenseStatus,
  title: z.string(),
  totalAmount: Money,
  paidBy: Id,
  splitType: SplitType,
  splitInput: SplitInputSchema,
  splits: z.array(SplitRow),
  participantIds: z.array(Id),
  receiptPath: z.string().nullable(),
  note: z.string().nullable(),
  expenseDate: IsoDateTime,
  createdBy: Id,
  updatedBy: Id,
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
});
export type Expense = z.infer<typeof Expense>;

export const PreviewExpenseRequest = z.object({ totalAmount: Money, paidBy: Id, split: SplitInputSchema });
export type PreviewExpenseRequest = z.infer<typeof PreviewExpenseRequest>;
export const PreviewExpenseResponse = z.object({ splits: z.array(SplitRow) });
export type PreviewExpenseResponse = z.infer<typeof PreviewExpenseResponse>;

export const ReceiptUploadUrlResponse = z.object({
  uploadUrl: z.string(),
  receiptPath: z.string(),
  expiresAt: IsoDateTime,
});
export type ReceiptUploadUrlResponse = z.infer<typeof ReceiptUploadUrlResponse>;

export const DownloadUrlResponse = z.object({ downloadUrl: z.string(), expiresAt: IsoDateTime });
export type DownloadUrlResponse = z.infer<typeof DownloadUrlResponse>;

export const ExpenseHistoryEntry = z.object({
  version: Version,
  snapshot: Expense,
  changedBy: Id,
  changedAt: IsoDateTime,
});
export type ExpenseHistoryEntry = z.infer<typeof ExpenseHistoryEntry>;
export const ExpenseHistoryList = paginated(ExpenseHistoryEntry);
