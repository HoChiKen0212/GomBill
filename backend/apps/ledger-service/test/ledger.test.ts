import { splitEqual } from '@gombill/domain-core';
import { Timestamp } from 'firebase-admin/firestore';
import { describe, expect, it } from 'vitest';
import {
  applyExpenseChange,
  applySettlement,
  assertNoPendingForPair,
  assertWithinSuggestion,
  emptyBalances,
  memberBalanceChanges,
  rebuildFromSources,
  recompute,
  type BalancesDoc,
} from '../src/domain/ledger.js';
import { signPaymentIntent, verifyPaymentIntent } from '../src/domain/payment-token.js';

const t0 = Timestamp.fromMillis(1_000);
const t1 = Timestamp.fromMillis(2_000);
const lunch = { paidBy: 'A', totalAmount: 600_000, splits: splitEqual(600_000, ['A', 'B', 'C'], 'A') };

function afterLunch(): BalancesDoc {
  return recompute(applyExpenseChange(emptyBalances(['u1', 'u2']), null, lunch), t0);
}

describe('khoản chi → số dư', () => {
  it('tạo khoản chi: net = provisional, gợi ý B,C trả A', () => {
    const s = afterLunch();
    expect(s.net).toEqual({ A: 400_000, B: -200_000, C: -200_000 });
    expect(s.provisional).toEqual(s.net);
    expect(s.suggestions).toEqual([
      { from: 'B', to: 'A', amount: 200_000 },
      { from: 'C', to: 'A', amount: 200_000 },
    ]);
    expect(Object.keys(s.debtSince).sort()).toEqual(['B', 'C']);
    expect(s.version).toBe(1);
  });

  it('xóa khoản chi đưa số dư về 0', () => {
    const s = recompute(applyExpenseChange(afterLunch(), lunch, { ...lunch, deleted: true }), t1);
    expect(s.net).toEqual({});
    expect(s.suggestions).toEqual([]);
    expect(s.debtSince).toEqual({});
  });
});

describe('tất toán 2 bước (BR-09, BR-11, BR-13b)', () => {
  const settlement = { settlementId: 'K7Q2M9XA', fromMemberId: 'B', toMemberId: 'A', amount: 200_000, createdAt: t1 };

  it('PENDING chỉ đổi số dư tạm tính → B không còn được gợi ý trả lần nữa', () => {
    const s = recompute(applySettlement(afterLunch(), settlement, 'REQUESTED'), t1);
    expect(s.net.B).toBe(-200_000);
    expect(s.provisional.B).toBeUndefined();
    expect(s.suggestions).toEqual([{ from: 'C', to: 'A', amount: 200_000 }]);
    expect(() => assertNoPendingForPair(s, 'B', 'A')).toThrow('SETTLEMENT_PENDING_EXISTS');
  });

  it('CONFIRMED làm net của B về 0', () => {
    const pending = recompute(applySettlement(afterLunch(), settlement, 'REQUESTED'), t1);
    const done = recompute(applySettlement(pending, settlement, 'CONFIRMED_FROM_PENDING'), t1);
    expect(done.net).toEqual({ A: 200_000, C: -200_000 });
    expect(done.pending).toEqual([]);
  });

  it('REJECTED trả lại số dư tạm tính', () => {
    const pending = recompute(applySettlement(afterLunch(), settlement, 'REQUESTED'), t1);
    const rejected = recompute(applySettlement(pending, settlement, 'REVOKED'), t1);
    expect(rejected.provisional).toEqual(afterLunch().provisional);
    expect(rejected.suggestions).toEqual(afterLunch().suggestions);
  });

  it('BR-11: không vượt quá gợi ý, cho phép trả một phần', () => {
    const s = afterLunch();
    expect(() => assertWithinSuggestion(s, 'B', 'A', 100_000)).not.toThrow();
    expect(() => assertWithinSuggestion(s, 'B', 'A', 200_001)).toThrow('AMOUNT_EXCEEDS_SUGGESTION');
    expect(() => assertWithinSuggestion(s, 'A', 'B', 1)).toThrow('AMOUNT_EXCEEDS_SUGGESTION');
  });

  it('phát member_balance_changed cho người thay đổi', () => {
    const before = afterLunch();
    const after = recompute(applySettlement(before, settlement, 'REQUESTED'), t1);
    expect(memberBalanceChanges(before, after)).toEqual(
      expect.arrayContaining([
        { memberId: 'A', net: 400_000, hasPending: true },
        { memberId: 'B', net: -200_000, hasPending: true },
      ]),
    );
  });
});

describe('đối soát', () => {
  it('tính lại từ nguồn khớp với cập nhật tăng dần', () => {
    const rebuilt = rebuildFromSources(
      [{ groupId: 'g', expenseId: 'e', version: 1, deleted: false, ...lunch }],
      [
        { fromMemberId: 'B', toMemberId: 'A', amount: 200_000, status: 'CONFIRMED' },
        { fromMemberId: 'C', toMemberId: 'A', amount: 50_000, status: 'PENDING' },
        { fromMemberId: 'C', toMemberId: 'A', amount: 10_000, status: 'REJECTED' },
      ],
    );
    expect(rebuilt.net).toEqual({ A: 200_000, C: -200_000 });
    expect(rebuilt.provisional).toEqual({ A: 150_000, C: -150_000 });
  });
});

describe('paymentToken', () => {
  const intent = { g: 'g1', f: 'B', t: 'A', a: 200_000, r: 'K7Q2M9XA', e: Date.now() + 60_000 };

  it('ký và xác minh', () => {
    expect(verifyPaymentIntent(signPaymentIntent(intent, 's'), 's', 'g1')).toEqual(intent);
  });

  it('từ chối sai nhóm, sai khóa, hết hạn', () => {
    const token = signPaymentIntent(intent, 's');
    expect(() => verifyPaymentIntent(token, 's', 'g2')).toThrow('PAYMENT_TOKEN_INVALID');
    expect(() => verifyPaymentIntent(token, 'x', 'g1')).toThrow('PAYMENT_TOKEN_INVALID');
    expect(() => verifyPaymentIntent(signPaymentIntent({ ...intent, e: 1 }, 's'), 's', 'g1')).toThrow('PAYMENT_TOKEN_INVALID');
  });
});
