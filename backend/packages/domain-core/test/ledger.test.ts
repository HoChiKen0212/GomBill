import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  applyDelta,
  assertZeroSum,
  balancesEqual,
  diffBalances,
  expenseContribution,
  settlementContribution,
  simplifyDebts,
  splitEqual,
  suggestedAmount,
  type Balances,
} from '../src/index.js';

describe('BR-07 — số dư', () => {
  it('đóng góp của khoản chi có tổng = 0', () => {
    const splits = splitEqual(600_000, ['A', 'B', 'C'], 'A');
    const c = expenseContribution({ paidBy: 'A', totalAmount: 600_000, splits });
    expect(c).toEqual({ A: 400_000, B: -200_000, C: -200_000 });
    expect(() => assertZeroSum(c)).not.toThrow();
  });

  it('khoản chi đã xóa không đóng góp', () => {
    expect(expenseContribution({ paidBy: 'A', totalAmount: 1, splits: [], deleted: true })).toEqual({});
    expect(expenseContribution(null)).toEqual({});
  });

  it('sửa khoản chi: delta = mới − cũ', () => {
    const oldC = expenseContribution({ paidBy: 'A', totalAmount: 300, splits: splitEqual(300, ['A', 'B', 'C'], 'A') });
    const newC = expenseContribution({ paidBy: 'B', totalAmount: 200, splits: splitEqual(200, ['A', 'B'], 'B') });
    const net = applyDelta(oldC, diffBalances(newC, oldC));
    expect(balancesEqual(net, newC)).toBe(true);
  });

  it('tất toán làm số dư về 0', () => {
    const net: Balances = { A: 200_000, B: -200_000 };
    const after = applyDelta(net, settlementContribution({ fromMemberId: 'B', toMemberId: 'A', amount: 200_000 }));
    expect(balancesEqual(after, {})).toBe(true);
  });

  it('phát hiện vi phạm bất biến', () => {
    expect(() => assertZeroSum({ A: 1 })).toThrow('LEDGER_INVARIANT_BROKEN:1');
  });
});

describe('BR-09 — rút gọn nợ', () => {
  it('ví dụ SRS: A nợ B 50k, B nợ C 50k → A trả C 50k', () => {
    expect(simplifyDebts({ A: -50_000, B: 0, C: 50_000 })).toEqual([{ from: 'A', to: 'C', amount: 50_000 }]);
  });

  it('tổng ≠ 0 → lỗi', () => {
    expect(() => simplifyDebts({ A: -1 })).toThrow('LEDGER_INVARIANT_BROKEN');
  });

  it('suggestedAmount', () => {
    const t = simplifyDebts({ A: -100, B: 100 });
    expect(suggestedAmount(t, 'A', 'B')).toBe(100);
    expect(suggestedAmount(t, 'B', 'A')).toBe(0);
  });

  const balancesArb = fc
    .uniqueArray(fc.string({ minLength: 1, maxLength: 4 }), { minLength: 2, maxLength: 20 })
    .chain((ids) =>
      fc
        .array(fc.integer({ min: -5_000_000, max: 5_000_000 }), { minLength: ids.length - 1, maxLength: ids.length - 1 })
        .map((vals) => {
          const b: Balances = {};
          vals.forEach((v, i) => (b[ids[i]!] = v));
          b[ids[ids.length - 1]!] = -vals.reduce((a, v) => a + v, 0);
          return b;
        }),
    );

  it('thuộc tính: mỗi người chuyển/nhận đúng |số dư|, ≤ N−1 giao dịch, ổn định', () => {
    fc.assert(
      fc.property(balancesArb, (b) => {
        const transfers = simplifyDebts(b);
        const settled: Balances = { ...b };
        for (const t of transfers) {
          expect(t.amount).toBeGreaterThan(0);
          settled[t.from] = (settled[t.from] ?? 0) + t.amount;
          settled[t.to] = (settled[t.to] ?? 0) - t.amount;
        }
        expect(balancesEqual(settled, {})).toBe(true);
        const nonZero = Object.values(b).filter((v) => v !== 0).length;
        expect(transfers.length).toBeLessThanOrEqual(Math.max(nonZero - 1, 0));
        expect(simplifyDebts(b)).toEqual(transfers);
      }),
    );
  });
});
