import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  allocateByWeights,
  basisPointsToPercentString,
  computeSplits,
  DomainRuleError,
  MAX_TOTAL,
  percentToBasisPoints,
  splitEqual,
  splitExact,
  splitPercent,
} from '../src/index.js';

const amounts = (splits: { memberId: string; owedAmount: number }[]) =>
  Object.fromEntries(splits.map((s) => [s.memberId, s.owedAmount]));

describe('BR-05 — chia đều, phần dư lớn nhất', () => {
  it('100.000 chia A,B,C; A trả → A 33.334', () => {
    expect(amounts(splitEqual(100_000, ['A', 'B', 'C'], 'A'))).toEqual({ A: 33_334, B: 33_333, C: 33_333 });
  });

  it('100.000 chia A,B,C; C trả → C 33.334', () => {
    expect(amounts(splitEqual(100_000, ['A', 'B', 'C'], 'C'))).toEqual({ A: 33_333, B: 33_333, C: 33_334 });
  });

  it('100.001 chia A,B,C; B trả → B 33.334, A 33.334', () => {
    expect(amounts(splitEqual(100_001, ['A', 'B', 'C'], 'B'))).toEqual({ A: 33_334, B: 33_334, C: 33_333 });
  });

  it('người trả không nằm trong danh sách chia → theo thứ tự đầu vào', () => {
    expect(amounts(splitEqual(100_000, ['B', 'C', 'D'], 'A'))).toEqual({ B: 33_334, C: 33_333, D: 33_333 });
  });

  it('người trả không chia, ưu tiên theo thứ tự thành viên trong nhóm', () => {
    expect(amounts(splitEqual(100_000, ['B', 'C', 'D'], 'A', ['A', 'D', 'C', 'B']))).toEqual({
      B: 33_333,
      C: 33_333,
      D: 33_334,
    });
  });

  it('từ chối danh sách rỗng, trùng thành viên, tổng không hợp lệ', () => {
    expect(() => splitEqual(1000, [], 'A')).toThrow('EMPTY_SPLIT');
    expect(() => splitEqual(1000, ['A', 'A'], 'A')).toThrow('DUPLICATE_MEMBER');
    expect(() => splitEqual(0, ['A'], 'A')).toThrow('INVALID_TOTAL');
    expect(() => splitEqual(10.5, ['A'], 'A')).toThrow('INVALID_TOTAL');
    expect(() => splitEqual(MAX_TOTAL + 1, ['A'], 'A')).toThrow('INVALID_TOTAL');
  });
});

describe('BR-04 — PERCENT và EXACT', () => {
  it('1.000 theo 33,33/33,33/33,34 → tổng 1.000, lệch < 1đ', () => {
    const items = [
      { memberId: 'A', basisPoints: 3333 },
      { memberId: 'B', basisPoints: 3333 },
      { memberId: 'C', basisPoints: 3334 },
    ];
    const res = splitPercent(1000, items, 'A');
    expect(res.reduce((s, r) => s + r.owedAmount, 0)).toBe(1000);
    for (const r of res) {
      const exact = (1000 * items.find((i) => i.memberId === r.memberId)!.basisPoints) / 10_000;
      expect(Math.abs(r.owedAmount - exact)).toBeLessThan(1);
    }
  });

  it('PERCENT tổng khác 100% bị từ chối', () => {
    expect(() => splitPercent(1000, [{ memberId: 'A', basisPoints: 9000 }], 'A')).toThrow('PERCENT_SUM_MISMATCH:1000');
  });

  it('EXACT tổng thiếu 10.000 → SPLIT_SUM_MISMATCH:10000', () => {
    const run = () =>
      splitExact(600_000, [
        { memberId: 'A', amount: 290_000 },
        { memberId: 'B', amount: 300_000 },
      ]);
    expect(run).toThrow('SPLIT_SUM_MISMATCH:10000');
    try {
      run();
    } catch (e) {
      expect(e).toBeInstanceOf(DomainRuleError);
      expect((e as DomainRuleError).diff).toBe(10_000);
    }
  });

  it('EXACT cho phép phần 0đ, từ chối số âm', () => {
    expect(amounts(splitExact(1000, [{ memberId: 'A', amount: 1000 }, { memberId: 'B', amount: 0 }]))).toEqual({
      A: 1000,
      B: 0,
    });
    expect(() => splitExact(1000, [{ memberId: 'A', amount: 1001 }, { memberId: 'B', amount: -1 }])).toThrow(
      'INVALID_AMOUNT',
    );
  });

  it('computeSplits điều phối đúng kiểu chia', () => {
    expect(computeSplits(600_000, { type: 'EQUAL', memberIds: ['A', 'B', 'C'] }, 'A')).toHaveLength(3);
  });
});

describe('percentToBasisPoints', () => {
  it.each([
    ['33,33', 3333],
    ['50', 5000],
    ['12.5', 1250],
    ['100', 10_000],
    ['0,01', 1],
  ])('%s → %d', (input, bp) => {
    expect(percentToBasisPoints(input)).toBe(bp);
  });

  it.each(['abc', '1,234', '100,01', '-5', ''])('từ chối %s', (input) => {
    expect(() => percentToBasisPoints(input)).toThrow('INVALID_PERCENT');
  });

  it('chuyển ngược để hiển thị', () => {
    expect(basisPointsToPercentString(3333)).toBe('33,33');
    expect(basisPointsToPercentString(1250)).toBe('12,5');
    expect(basisPointsToPercentString(5000)).toBe('50');
  });
});

describe('thuộc tính (property-based)', () => {
  const sharesArb = fc
    .uniqueArray(fc.string({ minLength: 1, maxLength: 6 }), { minLength: 1, maxLength: 30 })
    .chain((ids) =>
      fc.tuple(
        fc.constant(ids),
        fc.array(fc.integer({ min: 1, max: 10_000 }), { minLength: ids.length, maxLength: ids.length }),
      ),
    );

  it('Σ owedAmount = total và mỗi phần lệch < 1đ so với tỷ lệ thực', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: MAX_TOTAL }), sharesArb, (total, [ids, weights]) => {
        const shares = ids.map((id, i) => ({ memberId: id, weight: weights[i]! }));
        const res = allocateByWeights(total, shares, [ids[0]!]);
        const W = weights.reduce((a, b) => a + b, 0);
        expect(res.reduce((s, r) => s + r.owedAmount, 0)).toBe(total);
        res.forEach((r, i) => {
          const exact = (total * weights[i]!) / W;
          expect(Math.abs(r.owedAmount - exact)).toBeLessThan(1);
          expect(Number.isSafeInteger(r.owedAmount)).toBe(true);
        });
      }),
    );
  });

  it('kết quả không phụ thuộc lần chạy (tất định)', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 1_000_000 }), sharesArb, (total, [ids, weights]) => {
        const shares = ids.map((id, i) => ({ memberId: id, weight: weights[i]! }));
        expect(allocateByWeights(total, shares, ids)).toEqual(allocateByWeights(total, shares, ids));
      }),
    );
  });
});
