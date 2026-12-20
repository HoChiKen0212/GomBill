import type { Timestamp } from 'firebase/firestore';
import type { SplitInput } from '@gombill/domain-core';

/**
 * Hình dạng các document app ĐỌC realtime (docs/04 mục 2).
 * Đây là read model do từng service sở hữu — chỉ đổi khi backend đổi hợp đồng ở docs/04.
 * Tiền luôn là số nguyên VND; mọi dữ liệu tiền tham chiếu `memberId`, không phải uid.
 */

/** identity-db/users/{uid} — chỉ chính chủ đọc được */
export interface UserDoc {
  uid: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  avatarPath: string | null;
  paymentAccount: {
    bankBin: string;
    bankShortName: string;
    accountNumber: string;
    accountName: string;
  } | null;
  version: number;
  updatedAt: Timestamp;
}

export type MemberRole = 'ADMIN' | 'MEMBER';
export type MemberStatus = 'ACTIVE' | 'GUEST' | 'REMOVED';

export interface MemberDoc {
  displayName: string;
  userId: string | null;
  role: MemberRole;
  status: MemberStatus;
  joinedAt: Timestamp;
  order: number;
}

/** group-db/groups/{groupId} */
export interface GroupDoc {
  name: string;
  status: 'ACTIVE' | 'ARCHIVED';
  createdBy: string;
  memberUids: string[];
  members: Record<string, MemberDoc>;
  /** Chỉ hiển thị cho Admin ở UI */
  inviteCode: string;
  version: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

/** expense-db/groups/{groupId}/expenses/{expenseId} */
export interface ExpenseDoc {
  title: string;
  totalAmount: number;
  paidBy: string;
  splitType: SplitInput['type'];
  /** Đầu vào gốc để mở lại form sửa */
  splitInput: SplitInput;
  splits: { memberId: string; owedAmount: number }[];
  participantIds: string[];
  receiptPath: string | null;
  note: string | null;
  expenseDate: Timestamp;
  status: 'ACTIVE' | 'DELETED';
  createdBy: string;
  updatedBy: string;
  version: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface Transfer {
  from: string;
  to: string;
  amount: number;
}

/** ledger-db/balances/{groupId} */
export interface BalancesDoc {
  memberUids: string[];
  /** Số dư thật: > 0 sắp nhận, < 0 đang nợ (tổng luôn = 0) */
  net: Record<string, number>;
  /** Số dư tạm tính (đã trừ khoản đang chờ xác nhận) — gợi ý tính trên số này (BR-09) */
  provisional: Record<string, number>;
  suggestions: Transfer[];
  pending: (Transfer & { settlementId: string; createdAt: Timestamp })[];
  debtSince: Record<string, Timestamp>;
  lastExpenseVersionAt: Timestamp | null;
  version: number;
  updatedAt: Timestamp | null;
}

export type SettlementStatus = 'PENDING' | 'CONFIRMED' | 'REJECTED' | 'CANCELLED';

/** ledger-db/groups/{groupId}/settlements/{paymentRef} */
export interface SettlementDoc {
  fromMemberId: string;
  toMemberId: string;
  amount: number;
  method: 'VIETQR' | 'CASH';
  status: SettlementStatus;
  createdByUid: string;
  recordedByUid: string | null;
  rejectReason: string | null;
  note: string | null;
  proofPath?: string | null;
  statusHistory: { status: SettlementStatus; at: Timestamp; byUid: string }[];
  version: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export type NotificationType =
  | 'EXPENSE_CREATED'
  | 'EXPENSE_UPDATED'
  | 'EXPENSE_DELETED'
  | 'SETTLEMENT_REQUESTED'
  | 'SETTLEMENT_CONFIRMED'
  | 'SETTLEMENT_REJECTED'
  | 'SETTLEMENT_CANCELLED'
  | 'SETTLEMENT_AWAITING_CONFIRM'
  | 'REMINDER'
  | 'MEMBER_ADDED';

/** notification-db/users/{uid}/inbox/{notificationId} — `data` giống payload push */
export interface InboxDoc {
  type: NotificationType;
  title: string;
  body: string;
  data: {
    type: NotificationType;
    groupId: string;
    expenseId?: string;
    settlementId?: string;
    [key: string]: string | undefined;
  };
  read: boolean;
  createdAt: Timestamp;
  expireAt: Timestamp;
}

/** Document kèm id — kiểu trả về của các hook realtime */
export type WithId<T> = T & { id: string };
