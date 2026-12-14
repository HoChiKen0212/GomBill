import { DomainRuleError } from './errors.js';

/** BR-01: tối đa 10 tỷ đồng / khoản chi. MAX_TOTAL * 10_000 < Number.MAX_SAFE_INTEGER. */
export const MAX_TOTAL = 10_000_000_000;
/** BR-04: 100% = 10_000 basis points. */
export const FULL_BASIS_POINTS = 10_000;

export interface WeightedShare {
  memberId: string;
  /** Số nguyên > 0 */
  weight: number;
}

export interface Split {
  memberId: string;
  owedAmount: number;
}

export type SplitType = 'EQUAL' | 'EXACT' | 'PERCENT';

/** Đầu vào phép chia — giống hệt trường `split` của API tạo khoản chi. */
export type SplitInput =
  | { type: 'EQUAL'; memberIds: string[] }
  | { type: 'EXACT'; items: { memberId: string; amount: number }[] }
  | { type: 'PERCENT'; items: { memberId: string; basisPoints: number }[] };

export function assertValidTotal(total: number): void {
  if (!Number.isSafeInteger(total) || total <= 0 || total > MAX_TOTAL) {
    throw new DomainRuleError('INVALID_TOTAL');
  }
}

function assertUniqueMembers(ids: string[]): void {
  if (new Set(ids).size !== ids.length) throw new DomainRuleError('DUPLICATE_MEMBER');
}

/**
 * BR-05 — phương pháp phần dư lớn nhất.
 * Mỗi người nhận floor(total × w / W); số đồng còn dư cộng mỗi người 1đ theo thứ tự:
 * phần lẻ lớn hơn → thứ tự trong `priority` (người trả tiền đứng đầu) → thứ tự đầu vào.
 */
export function allocateByWeights(total: number, shares: WeightedShare[], priority: string[]): Split[] {
  assertValidTotal(total);
  if (shares.length === 0) throw new DomainRuleError('EMPTY_SPLIT');
  if (shares.some((s) => !Number.isSafeInteger(s.weight) || s.weight <= 0)) {
    throw new DomainRuleError('INVALID_WEIGHT');
  }
  assertUniqueMembers(shares.map((s) => s.memberId));

  const totalWeight = shares.reduce((sum, s) => sum + s.weight, 0);
  const rank = (id: string): number => {
    const i = priority.indexOf(id);
    return i === -1 ? Number.MAX_SAFE_INTEGER : i;
  };

  const rows = shares.map((s, idx) => {
    const numerator = total * s.weight;
    return {
      memberId: s.memberId,
      amount: Math.floor(numerator / totalWeight),
      remainder: numerator % totalWeight,
      idx,
    };
  });

  const leftover = total - rows.reduce((sum, r) => sum + r.amount, 0); // luôn < rows.length
  [...rows]
    .sort((a, b) => b.remainder - a.remainder || rank(a.memberId) - rank(b.memberId) || a.idx - b.idx)
    .slice(0, leftover)
    .forEach((r) => {
      r.amount += 1;
    });

  return rows.map((r) => ({ memberId: r.memberId, owedAmount: r.amount }));
}

/** BR-03 — EQUAL: weight = 1. */
export function splitEqual(total: number, memberIds: string[], paidBy: string, memberOrder: string[] = []): Split[] {
  return allocateByWeights(
    total,
    memberIds.map((id) => ({ memberId: id, weight: 1 })),
    [paidBy, ...memberOrder],
  );
}

/** BR-04 — PERCENT: weight = basisPoints, tổng phải = 10_000. */
export function splitPercent(
  total: number,
  items: { memberId: string; basisPoints: number }[],
  paidBy: string,
  memberOrder: string[] = [],
): Split[] {
  if (items.some((i) => !Number.isSafeInteger(i.basisPoints) || i.basisPoints <= 0)) {
    throw new DomainRuleError('INVALID_WEIGHT');
  }
  const sum = items.reduce((s, i) => s + i.basisPoints, 0);
  if (sum !== FULL_BASIS_POINTS) throw new DomainRuleError('PERCENT_SUM_MISMATCH', FULL_BASIS_POINTS - sum);
  return allocateByWeights(
    total,
    items.map((i) => ({ memberId: i.memberId, weight: i.basisPoints })),
    [paidBy, ...memberOrder],
  );
}

/** BR-04 — EXACT: tổng phải bằng đúng total (BR-02). */
export function splitExact(total: number, items: { memberId: string; amount: number }[]): Split[] {
  assertValidTotal(total);
  if (items.length === 0) throw new DomainRuleError('EMPTY_SPLIT');
  if (items.some((i) => !Number.isSafeInteger(i.amount) || i.amount < 0)) throw new DomainRuleError('INVALID_AMOUNT');
  assertUniqueMembers(items.map((i) => i.memberId));
  const sum = items.reduce((s, i) => s + i.amount, 0);
  if (sum !== total) throw new DomainRuleError('SPLIT_SUM_MISMATCH', total - sum);
  return items.map((i) => ({ memberId: i.memberId, owedAmount: i.amount }));
}

/**
 * Điểm vào duy nhất cho cả backend (nguồn sự thật — BR-06) và app (xem trước).
 * `memberOrder` = thứ tự thành viên trong nhóm (trường `order`).
 */
export function computeSplits(total: number, input: SplitInput, paidBy: string, memberOrder: string[] = []): Split[] {
  switch (input.type) {
    case 'EQUAL':
      return splitEqual(total, input.memberIds, paidBy, memberOrder);
    case 'EXACT':
      return splitExact(total, input.items);
    case 'PERCENT':
      return splitPercent(total, input.items, paidBy, memberOrder);
  }
}

/** Danh sách memberId xuất hiện trong đầu vào phép chia. */
export function splitInputMemberIds(input: SplitInput): string[] {
  return input.type === 'EQUAL' ? [...input.memberIds] : input.items.map((i) => i.memberId);
}

/**
 * Đổi chuỗi phần trăm người dùng nhập (tối đa 2 chữ số thập phân, dấu `.` hoặc `,`) sang basis point.
 * "33,33" → 3333 · "50" → 5000 · "12.5" → 1250.
 */
export function percentToBasisPoints(input: string): number {
  const normalized = input.trim().replace(',', '.');
  const match = /^(\d{1,3})(?:\.(\d{1,2}))?$/.exec(normalized);
  if (!match) throw new DomainRuleError('INVALID_PERCENT');
  const whole = Number(match[1]);
  const frac = Number((match[2] ?? '').padEnd(2, '0'));
  const bp = whole * 100 + frac;
  if (bp > FULL_BASIS_POINTS) throw new DomainRuleError('INVALID_PERCENT');
  return bp;
}

export function basisPointsToPercentString(bp: number): string {
  const whole = Math.floor(bp / 100);
  const frac = bp % 100;
  return frac === 0 ? String(whole) : `${whole},${String(frac).padStart(2, '0').replace(/0$/, '')}`;
}
