import { computeSplits, DomainRuleError, percentToBasisPoints, type SplitInput } from '@gombill/domain-core';

/**
 * Xem trước phép chia NGAY TRÊN MÁY bằng đúng thuật toán của backend (ADR-08, BR-05):
 * 100.000đ chia 3, A trả → A 33.334 / B 33.333 / C 33.333.
 * Không gọi API mỗi lần gõ phím; BE vẫn kiểm tra lại khi lưu.
 */
export type SplitMode = 'EQUAL' | 'EXACT' | 'PERCENT';

export interface SplitFormState {
  mode: SplitMode;
  /** EQUAL: người tham gia */
  memberIds: string[];
  /** EXACT: chuỗi chữ số theo memberId */
  exact: Record<string, string>;
  /** PERCENT: chuỗi "33.33" theo memberId (tối đa 2 số lẻ) */
  percent: Record<string, string>;
}

export type PreviewResult =
  | { ok: true; input: SplitInput; splits: { memberId: string; owedAmount: number }[] }
  /** remaining: còn thiếu (dương) / thừa (âm) — đơn vị đồng (EXACT) hoặc basis point = 1/100 % (PERCENT) */
  | { ok: false; reason: 'INCOMPLETE' | 'SPLIT_SUM_MISMATCH' | 'INVALID_PERCENT'; remaining?: number };

export function toSplitInput(form: SplitFormState): SplitInput {
  switch (form.mode) {
    case 'EQUAL':
      return { type: 'EQUAL', memberIds: form.memberIds };
    case 'EXACT':
      return {
        type: 'EXACT',
        items: Object.entries(form.exact)
          .filter(([, v]) => v !== '')
          .map(([memberId, v]) => ({ memberId, amount: Number(v) })),
      };
    case 'PERCENT':
      return {
        type: 'PERCENT',
        items: Object.entries(form.percent)
          .filter(([, v]) => v !== '')
          .map(([memberId, v]) => ({ memberId, basisPoints: percentToBasisPoints(v) })),
      };
  }
}

/** "Còn lại: X đ" cho chế độ Số tiền cụ thể */
export function exactRemaining(total: number, exact: Record<string, string>): number {
  return total - Object.values(exact).reduce((sum, v) => sum + (v ? Number(v) : 0), 0);
}

export function previewSplits(total: number, paidBy: string, form: SplitFormState, memberOrder: string[]): PreviewResult {
  if (total <= 0 || !paidBy) return { ok: false, reason: 'INCOMPLETE' };
  try {
    const input = toSplitInput(form);
    return { ok: true, input, splits: computeSplits(total, input, paidBy, memberOrder) };
  } catch (e) {
    if (e instanceof DomainRuleError) {
      if (e.code === 'INVALID_PERCENT') return { ok: false, reason: 'INVALID_PERCENT' };
      if (e.code === 'SPLIT_SUM_MISMATCH' || e.code === 'PERCENT_SUM_MISMATCH')
        return { ok: false, reason: 'SPLIT_SUM_MISMATCH', remaining: e.diff };
    }
    return { ok: false, reason: 'INCOMPLETE' };
  }
}
