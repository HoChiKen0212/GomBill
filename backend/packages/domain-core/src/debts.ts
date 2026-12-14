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

/**
 * BR-08/BR-09 — rút gọn nợ chéo bằng heuristic tham lam:
 * mỗi vòng ghép người nợ nhiều nhất với chủ nợ lớn nhất.
 * Đảm bảo ≤ N−1 giao dịch; KHÔNG đảm bảo tối thiểu tuyệt đối (bài toán NP-hard).
 * Tie-break theo id → kết quả ổn định với cùng đầu vào.
 */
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

/** Số tiền gợi ý `from` → `to` (0 nếu không có). Dùng cho BR-11. */
export function suggestedAmount(transfers: Transfer[], from: string, to: string): number {
  return transfers.find((t) => t.from === from && t.to === to)?.amount ?? 0;
}
