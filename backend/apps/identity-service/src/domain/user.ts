import type { Me, PaymentAccount } from '@gombill/contracts';
import { sanitizeTransferText } from '@gombill/domain-core';
import { iso, type TimeLike } from '@gombill/platform';
import type { Timestamp } from 'firebase-admin/firestore';

export interface PaymentAccountDoc {
  bankBin: string;
  bankShortName: string;
  accountNumber: string;
  accountName: string;
  updatedAt: Timestamp;
}

/** identity-db/users/{uid} — BE-03 mục 2.1 */
export interface UserDoc {
  uid: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  avatarPath: string | null;
  paymentAccount: PaymentAccountDoc | null;
  status: 'ACTIVE' | 'DELETED';
  version: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export const DELETED_USER_NAME = 'Người dùng đã xóa';

/** Tên hiển thị mặc định khi tạo hồ sơ: tên người dùng nhập → tên trong token → phần trước @ của email. */
export function defaultFullName(input: { fullName?: string; tokenName: string | null; email: string | null }): string {
  const candidate = input.fullName?.trim() || input.tokenName?.trim() || input.email?.split('@')[0]?.trim();
  return candidate && candidate.length > 0 ? candidate.slice(0, 100) : 'Người dùng GomBill';
}

/** Tên chủ tài khoản theo kiểu ngân hàng: IN HOA, không dấu (khớp nội dung VietQR). */
export function normalizeAccountName(name: string): string {
  return sanitizeTransferText(name, 100);
}

export function isOwnAvatarPath(uid: string, path: string): boolean {
  return path.startsWith(`avatars/${uid}/`) && !path.includes('..');
}

export function toPaymentAccountDto(p: PaymentAccountDoc): PaymentAccount {
  return {
    bankBin: p.bankBin,
    bankShortName: p.bankShortName,
    accountNumber: p.accountNumber,
    accountName: p.accountName,
    updatedAt: iso(p.updatedAt as TimeLike),
  };
}

export function toMeDto(u: UserDoc): Me {
  return {
    uid: u.uid,
    fullName: u.fullName,
    email: u.email,
    phone: u.phone,
    avatarPath: u.avatarPath,
    paymentAccount: u.paymentAccount ? toPaymentAccountDto(u.paymentAccount) : null,
    status: u.status,
    version: u.version,
    createdAt: iso(u.createdAt),
    updatedAt: iso(u.updatedAt),
  };
}
