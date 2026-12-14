import { DomainRuleError } from './errors.js';
import type { Split } from './split.js';

/** memberId → số dư (VND, số nguyên). Dương = được nhận, âm = đang nợ. */
export type Balances = Record<string, number>;

export interface ExpenseLike {
  paidBy: string;
  totalAmount: number;
  splits: Split[];
  deleted?: boolean;
}

export interface SettlementLike {
  fromMemberId: string;
  toMemberId: string;
  amount: number;
}

/** BR-07 — đóng góp của một khoản chi vào số dư ròng. Tổng luôn = 0. */
export function expenseContribution(e: ExpenseLike | null | undefined): Balances {
  if (!e || e.deleted) return {};
  const c: Balances = { [e.paidBy]: e.totalAmount };
  for (const s of e.splits) c[s.memberId] = (c[s.memberId] ?? 0) - s.owedAmount;
  return c;
}

/** Tất toán: người trả tăng số dư, người nhận giảm. */
export function settlementContribution(s: SettlementLike): Balances {
  return { [s.fromMemberId]: s.amount, [s.toMemberId]: -s.amount };
}

export function applyDelta(base: Balances, add: Balances, sign: 1 | -1 = 1): Balances {
  const out: Balances = { ...base };
  for (const [id, v] of Object.entries(add)) out[id] = (out[id] ?? 0) + sign * v;
  return out;
}

/** delta = contribution(new) − contribution(old). */
export function diffBalances(next: Balances, prev: Balances): Balances {
  return applyDelta(next, prev, -1);
}

export function sumBalances(b: Balances): number {
  return Object.values(b).reduce((a, v) => a + v, 0);
}

export function assertZeroSum(b: Balances): void {
  const sum = sumBalances(b);
  if (sum !== 0) throw new DomainRuleError('LEDGER_INVARIANT_BROKEN', sum);
}

/** Bỏ các key có giá trị 0 để document gọn và so sánh ổn định. */
export function compactBalances(b: Balances): Balances {
  const out: Balances = {};
  for (const [id, v] of Object.entries(b)) if (v !== 0) out[id] = v;
  return out;
}

export function balancesEqual(a: Balances, b: Balances): boolean {
  const ca = compactBalances(a);
  const cb = compactBalances(b);
  const keys = new Set([...Object.keys(ca), ...Object.keys(cb)]);
  for (const k of keys) if ((ca[k] ?? 0) !== (cb[k] ?? 0)) return false;
  return true;
}
