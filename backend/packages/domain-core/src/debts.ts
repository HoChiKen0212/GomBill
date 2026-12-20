import { assertZeroSum, type Balances } from './balances.js';

export interface Transfer {
  from: string;
  to: string;
  amount: number;
}

interface Party {
  id: string;
  amt: number;
}

const byAmountDesc = (a: Party, b: Party): number => b.amt - a.amt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** BR-08/BR-09 — tham lam: ≤ N−1 giao dịch, không đảm bảo tối thiểu (NP-hard); tie-break theo id. */
export function simplifyDebts(balances: Balances): Transfer[] {
  assertZeroSum(balances);
  const debtors: Party[] = Object.entries(balances)
    .filter(([, v]) => v < 0)
    .map(([id, v]) => ({ id, amt: -v }));
  const creditors: Party[] = Object.entries(balances)
    .filter(([, v]) => v > 0)
    .map(([id, v]) => ({ id, amt: v }));

  const transfers: Transfer[] = [];
  while (debtors.length > 0 && creditors.length > 0) {
    debtors.sort(byAmountDesc);
    creditors.sort(byAmountDesc);
    const d = debtors[0]!;
    const c = creditors[0]!;
    const x = Math.min(d.amt, c.amt);
    transfers.push({ from: d.id, to: c.id, amount: x });
    d.amt -= x;
    c.amt -= x;
    if (d.amt === 0) debtors.shift();
    if (c.amt === 0) creditors.shift();
  }
  return transfers;
}

/** BR-11 — 0 nếu không có. */
export function suggestedAmount(transfers: Transfer[], from: string, to: string): number {
  return transfers.find((t) => t.from === from && t.to === to)?.amount ?? 0;
}
