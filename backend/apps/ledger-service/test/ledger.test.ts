import { splitEqual } from '@gombill/domain-core';
import { Timestamp } from 'firebase-admin/firestore';
import { describe, expect, it } from 'vitest';
import {
  applyExpenseChange,
  applySettlement,
  assertCanViewProof,
  assertNoPendingForPair,
  assertProofPath,
  assertWithinSuggestion,
  emptyBalances,
  memberBalanceChanges,
  rebuildFromSources,
  recompute,
  recordOutcome,
  toSettlementDto,
  type SettlementDoc,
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

describe('BR-12 — ghi nhận tiền mặt: ai được ghi và ra trạng thái nào', () => {
  // A là chủ nợ (User), B là người nợ (User), C là thành viên khác (User), G1/G2 là khách
  const user = (memberId: string) => ({ memberId, isUser: true });
  const guest = (memberId: string) => ({ memberId, isUser: false });
  const as = (memberId: string, isAdmin = false) => ({ memberId, isAdmin });

  it('người nợ ghi cho chủ nợ là User (vd chủ nợ chưa có ngân hàng) → PENDING', () => {
    expect(recordOutcome(as('B'), user('B'), user('A'))).toBe('PENDING');
  });

  it('chủ nợ tự ghi → CONFIRMED', () => {
    expect(recordOutcome(as('A'), user('B'), user('A'))).toBe('CONFIRMED');
  });

  it('Admin ghi cho bất kỳ cặp nào → CONFIRMED, kể cả hai khách', () => {
    expect(recordOutcome(as('C', true), user('B'), user('A'))).toBe('CONFIRMED');
    expect(recordOutcome(as('C', true), guest('G1'), guest('G2'))).toBe('CONFIRMED');
  });

  it('người nợ (User) ghi cho chủ nợ là khách → CONFIRMED', () => {
    expect(recordOutcome(as('B'), user('B'), guest('G1'))).toBe('CONFIRMED');
  });

  it('người ngoài cặp → FORBIDDEN', () => {
    expect(() => recordOutcome(as('C'), user('B'), user('A'))).toThrow('FORBIDDEN');
    expect(() => recordOutcome(as('C'), guest('G1'), guest('G2'))).toThrow('FORBIDDEN');
  });

  it('khoản chờ của người nợ đi vào pending như VietQR; đã có khoản chờ cùng cặp → SETTLEMENT_PENDING_EXISTS', () => {
    const cash = { settlementId: 'C1', fromMemberId: 'B', toMemberId: 'A', amount: 200_000, createdAt: t1 };
    const s = recompute(applySettlement(afterLunch(), cash, 'REQUESTED'), t1);
    expect(s.pending.map((p) => p.settlementId)).toEqual(['C1']);
    expect(s.net.B).toBe(-200_000); // net chỉ đổi khi chủ nợ xác nhận
    expect(s.provisional.B).toBeUndefined(); // số dư 0 bị lược khỏi map
    expect(s.suggestions).toEqual([{ from: 'C', to: 'A', amount: 200_000 }]); // BR-09: gợi ý theo provisional
    expect(() => assertNoPendingForPair(s, 'B', 'A')).toThrow('SETTLEMENT_PENDING_EXISTS');
    expect(() => assertNoPendingForPair(s, 'C', 'A')).not.toThrow();
  });
});

describe('ảnh chụp màn hình chuyển khoản', () => {
  const doc = (proofPath?: string | null): SettlementDoc => ({
    fromMemberId: 'B',
    toMemberId: 'A',
    amount: 200_000,
    method: 'VIETQR',
    status: 'PENDING',
    createdByUid: 'uB',
    recordedByUid: null,
    rejectReason: null,
    note: null,
    ...(proofPath === undefined ? {} : { proofPath }),
    statusHistory: [{ status: 'PENDING', at: t1, byUid: 'uB' }],
    version: 1,
    createdAt: t1,
    updatedAt: t1,
  });

  it('chỉ nhận đường dẫn do upload-url sinh, trong thư mục của nhóm', () => {
    expect(() => assertProofPath('g1', 'proofs/g1/01ARZ3NDEKTSV4RRFFQ69G5FAV.png')).not.toThrow();
    expect(() => assertProofPath('g1', null)).not.toThrow();
    expect(() => assertProofPath('g1', 'proofs/g2/01ARZ3NDEKTSV4RRFFQ69G5FAV.png')).toThrow('proofPath');
    expect(() => assertProofPath('g1', 'receipts/g1/01ARZ3NDEKTSV4RRFFQ69G5FAV.png')).toThrow('proofPath');
    expect(() => assertProofPath('g1', 'proofs/g1/../x.png')).toThrow('proofPath');
  });

  it('chỉ người nợ, chủ nợ và Admin được xem', () => {
    expect(() => assertCanViewProof({ memberId: 'B', isAdmin: false }, doc())).not.toThrow();
    expect(() => assertCanViewProof({ memberId: 'A', isAdmin: false }, doc())).not.toThrow();
    expect(() => assertCanViewProof({ memberId: 'C', isAdmin: true }, doc())).not.toThrow();
    expect(() => assertCanViewProof({ memberId: 'C', isAdmin: false }, doc())).toThrow('FORBIDDEN');
  });

  it('bản ghi cũ chưa có trường proofPath trả về null', () => {
    expect(toSettlementDto('g1', 'S1', doc()).proofPath).toBeNull();
    expect(toSettlementDto('g1', 'S1', doc('proofs/g1/01ARZ3NDEKTSV4RRFFQ69G5FAV.png')).proofPath).toBe(
      'proofs/g1/01ARZ3NDEKTSV4RRFFQ69G5FAV.png',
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
