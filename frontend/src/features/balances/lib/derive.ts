import type { Timestamp } from 'firebase/firestore';
import type { BalancesDoc, Transfer } from '@/data/models';

/**
 * Quy tắc suy ra hành động trên tab Công nợ (docs/04 mục 2.3, FE-02 S10).
 */
export interface BalanceView {
  myNet: number;
  myProvisional: number;
  toPay: Transfer[];
  toReceive: Transfer[];
  awaitingMyConfirmation: BalancesDoc['pending'];
  /** pending from == me → "Hủy"; đồng thời khóa nút Thanh toán tới người đó */
  myPendingPayments: BalancesDoc['pending'];
  others: Transfer[];
  allSettled: boolean;
}

export function deriveBalanceView(
  b: Pick<BalancesDoc, 'net' | 'provisional' | 'suggestions' | 'pending'>,
  me: string,
): BalanceView {
  return {
    myNet: b.net[me] ?? 0,
    myProvisional: b.provisional[me] ?? 0,
    toPay: b.suggestions.filter((s) => s.from === me),
    toReceive: b.suggestions.filter((s) => s.to === me),
    awaitingMyConfirmation: b.pending.filter((p) => p.to === me),
    myPendingPayments: b.pending.filter((p) => p.from === me),
    others: b.suggestions.filter((s) => s.from !== me && s.to !== me),
    allSettled: b.suggestions.length === 0 && b.pending.length === 0,
  };
}

export function isBalanceStale(
  latestExpenseUpdatedAt: Timestamp | undefined,
  b: { lastExpenseVersionAt: Timestamp | string | null } | null | undefined,
): boolean {
  if (!latestExpenseUpdatedAt || b === undefined) return false;
  const version = b?.lastExpenseVersionAt;
  if (!version) return true;
  return latestExpenseUpdatedAt.toMillis() > (typeof version === 'string' ? Date.parse(version) : version.toMillis());
}
