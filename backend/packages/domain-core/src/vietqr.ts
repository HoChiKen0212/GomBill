/** Bỏ dấu tiếng Việt (giữ nguyên chữ cái Latin). */
export function stripVietnamese(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D');
}

/**
 * Chỉ giữ chữ, số, khoảng trắng; IN HOA; cắt độ dài an toàn.
 * 25 ký tự là mức an toàn thường dùng để không bị ngân hàng cắt nội dung — cần kiểm chứng với VietQR/Napas.
 */
export function sanitizeTransferText(input: string, maxLen = 25): string {
  return stripVietnamese(input)
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export const PAYMENT_REF_PREFIX = 'GOMBILL';

export function buildTransferAddInfo(paymentRef: string): string {
  return sanitizeTransferText(`${PAYMENT_REF_PREFIX} ${paymentRef}`);
}

export interface VietQrParams {
  bankBin: string;
  accountNumber: string;
  accountName: string;
  amount: number;
  paymentRef: string;
  /** Mẫu ảnh của img.vietqr.io: compact | compact2 | qr_only | print */
  template?: string;
}

/**
 * URL ảnh QR từ img.vietqr.io. Tự mã hóa query (không dùng URLSearchParams để chạy giống nhau trên
 * Node và React Native) và mã hóa khoảng trắng thành %20.
 */
export function buildVietQrImageUrl(p: VietQrParams): string {
  const query = [
    ['amount', String(p.amount)],
    ['addInfo', buildTransferAddInfo(p.paymentRef)],
    ['accountName', sanitizeTransferText(p.accountName, 50)],
  ]
    .map(([k, v]) => `${k}=${encodeURIComponent(v!)}`)
    .join('&');
  const template = p.template ?? 'compact2';
  return `https://img.vietqr.io/image/${encodeURIComponent(p.bankBin)}-${encodeURIComponent(p.accountNumber)}-${template}.png?${query}`;
}

/** "0123456789" → "******6789" */
export function maskAccountNumber(accountNumber: string, visible = 4): string {
  if (accountNumber.length <= visible) return accountNumber;
  return '*'.repeat(accountNumber.length - visible) + accountNumber.slice(-visible);
}
