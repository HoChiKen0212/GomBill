import type { Expense, ExpenseHistoryEntry, SplitInputDto } from '@gombill/contracts';
import { computeSplits, splitInputMemberIds, type Split } from '@gombill/domain-core';
import { AppError, iso, memberOrder, type MemberDirectoryDoc, type MembershipView } from '@gombill/platform';
import type { Timestamp } from 'firebase-admin/firestore';

/** expense-db/groups/{groupId}/expenses/{expenseId} — BE-03 mục 2.3 */
export interface ExpenseDoc {
  title: string;
  totalAmount: number;
  paidBy: string;
  splitType: SplitInputDto['type'];
  /** Đầu vào gốc (kèm `type`) để mở lại form sửa. */
  splitInput: SplitInputDto;
  splits: Split[];
  participantIds: string[];
  receiptPath: string | null;
  note: string | null;
  expenseDate: Timestamp;
  status: 'ACTIVE' | 'DELETED';
  createdBy: string;
  updatedBy: string;
  version: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface ExpenseHistoryDoc {
  version: number;
  snapshot: ExpenseDoc;
  changedBy: string;
  changedAt: Timestamp;
}

/** Thành viên dùng được trong khoản chi: còn trong nhóm (ACTIVE hoặc khách). */
export function assertMembersUsable(directory: MemberDirectoryDoc, ids: string[]): void {
  const bad = [...new Set(ids)].filter((id) => {
    const m = directory.members[id];
    return !m || m.status === 'REMOVED';
  });
  if (bad.length > 0) {
    throw new AppError('VALIDATION_FAILED', 'Có thành viên không thuộc nhóm', {
      errors: bad.map((id) => ({ field: 'split', message: `memberId không hợp lệ: ${id}` })),
    });
  }
}

export function assertReceiptPath(groupId: string, receiptPath: string | null | undefined): void {
  if (!receiptPath) return;
  if (!new RegExp(`^receipts/${groupId}/[0-9A-Z]{26}\\.(jpg|png|heic)$`).test(receiptPath)) {
    throw new AppError('VALIDATION_FAILED', 'receiptPath không hợp lệ', { errors: [{ field: 'receiptPath', message: 'invalid' }] });
  }
}

/** BR-02..06: kiểm tra thành viên rồi tính phép chia ở backend (nguồn sự thật). */
export function calculateSplits(
  directory: MemberDirectoryDoc,
  input: { totalAmount: number; paidBy: string; split: SplitInputDto },
): { splits: Split[]; participantIds: string[] } {
  const ids = splitInputMemberIds(input.split);
  assertMembersUsable(directory, [input.paidBy, ...ids]);
  const splits = computeSplits(input.totalAmount, input.split, input.paidBy, memberOrder(directory));
  const participantIds = [...new Set([input.paidBy, ...splits.filter((s) => s.owedAmount > 0).map((s) => s.memberId)])];
  return { splits, participantIds };
}

/** Sửa/xóa: người tạo, người trả hoặc Admin. */
export function assertCanModify(expense: ExpenseDoc, actor: MembershipView): void {
  if (actor.isAdmin || expense.createdBy === actor.memberId || expense.paidBy === actor.memberId) return;
  throw new AppError('FORBIDDEN', 'Chỉ người tạo, người trả hoặc Admin được sửa khoản chi');
}

export function toExpenseDto(groupId: string, expenseId: string, e: ExpenseDoc): Expense {
  return {
    expenseId,
    groupId,
    version: e.version,
    status: e.status,
    title: e.title,
    totalAmount: e.totalAmount,
    paidBy: e.paidBy,
    splitType: e.splitType,
    splitInput: e.splitInput,
    splits: e.splits,
    participantIds: e.participantIds,
    receiptPath: e.receiptPath,
    note: e.note,
    expenseDate: iso(e.expenseDate),
    createdBy: e.createdBy,
    updatedBy: e.updatedBy,
    createdAt: iso(e.createdAt),
    updatedAt: iso(e.updatedAt),
  };
}

export function toHistoryDto(groupId: string, expenseId: string, h: ExpenseHistoryDoc): ExpenseHistoryEntry {
  return {
    version: h.version,
    snapshot: toExpenseDto(groupId, expenseId, h.snapshot),
    changedBy: h.changedBy,
    changedAt: iso(h.changedAt),
  };
}
