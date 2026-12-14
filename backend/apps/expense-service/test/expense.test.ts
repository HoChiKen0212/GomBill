import type { MemberDirectoryDoc, MembershipView } from '@gombill/platform';
import { Timestamp } from 'firebase-admin/firestore';
import { describe, expect, it } from 'vitest';
import { assertCanModify, assertReceiptPath, calculateSplits, type ExpenseDoc } from '../src/domain/expense.js';

const directory: MemberDirectoryDoc = {
  name: 'Đà Lạt',
  version: 1,
  updatedAt: Timestamp.fromMillis(0),
  members: {
    mem_01: { userId: 'uid_1', displayName: 'A', role: 'ADMIN', status: 'ACTIVE', order: 0 },
    mem_02: { userId: 'uid_2', displayName: 'B', role: 'MEMBER', status: 'ACTIVE', order: 1 },
    mem_03: { userId: null, displayName: 'C', role: 'MEMBER', status: 'GUEST', order: 2 },
    mem_04: { userId: 'uid_4', displayName: 'D', role: 'MEMBER', status: 'REMOVED', order: 3 },
  },
};

describe('calculateSplits', () => {
  it('US-06 AC3: 100.000 chia 3, A trả → 33.334/33.333/33.333', () => {
    const r = calculateSplits(directory, {
      totalAmount: 100_000,
      paidBy: 'mem_01',
      split: { type: 'EQUAL', memberIds: ['mem_01', 'mem_02', 'mem_03'] },
    });
    expect(r.splits.map((s) => s.owedAmount)).toEqual([33_334, 33_333, 33_333]);
    expect(r.participantIds).toEqual(['mem_01', 'mem_02', 'mem_03']);
  });

  it('từ chối thành viên đã rời hoặc không tồn tại', () => {
    expect(() =>
      calculateSplits(directory, { totalAmount: 1000, paidBy: 'mem_01', split: { type: 'EQUAL', memberIds: ['mem_04'] } }),
    ).toThrow('VALIDATION_FAILED');
    expect(() =>
      calculateSplits(directory, { totalAmount: 1000, paidBy: 'mem_x', split: { type: 'EQUAL', memberIds: ['mem_01'] } }),
    ).toThrow('VALIDATION_FAILED');
  });

  it('EXACT sai tổng → lỗi domain SPLIT_SUM_MISMATCH', () => {
    expect(() =>
      calculateSplits(directory, {
        totalAmount: 600_000,
        paidBy: 'mem_01',
        split: { type: 'EXACT', items: [{ memberId: 'mem_01', amount: 590_000 }] },
      }),
    ).toThrow('SPLIT_SUM_MISMATCH:10000');
  });
});

describe('quyền & đường dẫn ảnh', () => {
  const expense = { createdBy: 'mem_02', paidBy: 'mem_03' } as ExpenseDoc;
  const view = (memberId: string, isAdmin = false) => ({ memberId, isAdmin }) as MembershipView;

  it('người tạo, người trả hoặc Admin được sửa', () => {
    expect(() => assertCanModify(expense, view('mem_02'))).not.toThrow();
    expect(() => assertCanModify(expense, view('mem_03'))).not.toThrow();
    expect(() => assertCanModify(expense, view('mem_01', true))).not.toThrow();
    expect(() => assertCanModify(expense, view('mem_09'))).toThrow('FORBIDDEN');
  });

  it('receiptPath phải nằm trong thư mục của nhóm', () => {
    expect(() => assertReceiptPath('g1', 'receipts/g1/01JF4A00000000000000000000.jpg')).not.toThrow();
    expect(() => assertReceiptPath('g1', 'receipts/g2/01JF4A00000000000000000000.jpg')).toThrow();
    expect(() => assertReceiptPath('g1', null)).not.toThrow();
  });
});
