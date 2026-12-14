import { MAX_TOTAL } from '@gombill/domain-core';

/**
 * Tiền luôn là số nguyên VND — không bao giờ dùng số thực (FE-01 mục 5, BR-01).
 * Ô nhập giữ chuỗi chữ số, hiển thị "600.000", gửi lên API số 600000.
 */
export { MAX_TOTAL };

const fmt = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 });

/** 600000 → "600.000đ" */
export function formatVnd(amount: number): string {
  return `${fmt.format(amount)}đ`;
}

/** Hiển thị trong ô nhập: "600000" → "600.000" */
export function formatDigits(digits: string): string {
  return digits ? fmt.format(Number(digits)) : '';
}

/** Lọc chữ số người dùng gõ, chặn vượt 10 tỷ. Trả về chuỗi chữ số. */
export function sanitizeAmountInput(text: string): string {
  const digits = text.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  if (!digits) return '';
  return Number(digits) > MAX_TOTAL ? String(MAX_TOTAL) : digits;
}

export function parseAmount(digits: string): number {
  return digits ? Number(digits) : 0;
}

/** Màu ngữ nghĩa theo FE-03 mục 3: dương = sắp nhận, âm = đang nợ */
export function balanceTone(amount: number): 'positive' | 'negative' | 'neutral' {
  if (amount > 0) return 'positive';
  if (amount < 0) return 'negative';
  return 'neutral';
}
