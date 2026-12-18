import type { NotificationItem, NotificationPreferences, NotificationType, SettlementMethod } from '@gombill/contracts';
import { iso } from '@gombill/platform';
import type { Timestamp } from 'firebase-admin/firestore';

/** notification-db/users/{uid}/inbox/{id} */
export interface InboxDoc {
  type: NotificationType;
  title: string;
  body: string;
  data: Record<string, string>;
  read: boolean;
  createdAt: Timestamp;
  /** createdAt + INBOX_RETENTION_MS — Firestore TTL xóa mục hộp thư sau mốc này (BE-05 K5). */
  expireAt: Timestamp;
}

/** Giữ mục hộp thư 90 ngày (BE-05 K5). */
export const INBOX_RETENTION_MS = 90 * 24 * 3_600_000;

/** notification-db/devices/{installationId} */
export interface DeviceDoc {
  uid: string;
  expoPushToken: string;
  platform: 'android' | 'ios';
  appVersion: string;
  lastSeenAt: Timestamp;
}

/** openDebts/{groupId} — projection từ ledger.balances_updated */
export interface OpenDebtsDoc {
  suggestions: { from: string; to: string; amount: number }[];
  debtSince: Record<string, string>;
  pending: { settlementId: string; from: string; to: string; amount: number; createdAt: string }[];
  version: number;
}

/** reminderLog/{groupId}_{from}_{to} hoặc reminderLog/awaiting_{settlementId} */
export interface ReminderLogDoc {
  lastManualAt?: Timestamp;
  lastAutoAt?: Timestamp;
  count: number;
}

export interface OutgoingNotification {
  uid: string;
  type: NotificationType;
  title: string;
  body: string;
  data: Record<string, string>;
}

export const MANUAL_REMINDER_INTERVAL_MS = 24 * 3_600_000; // BR-15
export const AUTO_REMINDER_MIN_AGE_MS = 3 * 24 * 3_600_000; // BR-16: nợ tồn tại ≥ 3 ngày
export const AUTO_REMINDER_REPEAT_MS = 3 * 24 * 3_600_000; // BR-16: lặp lại tối đa mỗi 3 ngày
export const AUTO_REMINDER_MIN_AMOUNT = 1_000; // BR-10 (chờ PO chốt Q3)
export const AWAITING_CONFIRM_AFTER_MS = 24 * 3_600_000; // BR-17
const VN_OFFSET_HOURS = 7; // Việt Nam không có giờ mùa hè

export const vnd = (n: number) => `${new Intl.NumberFormat('vi-VN').format(n)}đ`;

const minutesOf = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h! * 60 + m!;
};

/** BR-16: không gửi trong giờ yên tĩnh (mặc định 22:00–08:00, giờ Việt Nam). Hỗ trợ khoảng qua nửa đêm. */
export function isInQuietHours(now: Date, quiet: NotificationPreferences['quietHours']): boolean {
  const local = (now.getUTCHours() + VN_OFFSET_HOURS) % 24;
  const minutes = local * 60 + now.getUTCMinutes();
  const start = minutesOf(quiet.start);
  const end = minutesOf(quiet.end);
  if (start === end) return false;
  return start < end ? minutes >= start && minutes < end : minutes >= start || minutes < end;
}

export function autoReminderEnabled(prefs: NotificationPreferences, groupId: string): boolean {
  return prefs.autoReminder.byGroup[groupId] ?? prefs.autoReminder.default;
}

/** BR-15: còn bao lâu nữa mới được nhắc thủ công (0 = được nhắc ngay). */
export function manualReminderWaitMs(log: ReminderLogDoc | null, nowMs: number): number {
  const last = log?.lastManualAt?.toMillis();
  return last === undefined ? 0 : Math.max(0, last + MANUAL_REMINDER_INTERVAL_MS - nowMs);
}

export interface AutoReminderCandidate {
  from: string;
  to: string;
  amount: number;
}

/** BR-10, BR-16: các gợi ý đủ điều kiện nhắc tự động (chưa xét người dùng/tùy chọn/nhật ký). */
export function dueAutoReminders(debts: OpenDebtsDoc, nowMs: number): AutoReminderCandidate[] {
  return debts.suggestions.filter((s) => {
    const since = debts.debtSince[s.from];
    return s.amount >= AUTO_REMINDER_MIN_AMOUNT && since !== undefined && Date.parse(since) <= nowMs - AUTO_REMINDER_MIN_AGE_MS;
  });
}

export function autoReminderAllowedByLog(log: ReminderLogDoc | null, nowMs: number): boolean {
  const last = log?.lastAutoAt?.toMillis();
  return last === undefined || last <= nowMs - AUTO_REMINDER_REPEAT_MS;
}

/**
 * Tiêu đề push SETTLEMENT_REQUESTED: VietQR → "đã chuyển khoản"; tiền mặt (người nợ tự ghi nhận
 * khi chủ nợ chưa có ngân hàng, BR-12) → "đã trả tiền mặt".
 */
export function settlementRequestedTitle(debtorName: string, amount: number, method: SettlementMethod): string {
  return method === 'CASH'
    ? `${debtorName} báo đã trả ${vnd(amount)} tiền mặt`
    : `${debtorName} báo đã chuyển khoản ${vnd(amount)}`;
}

/** BR-17: tất toán PENDING quá 24 giờ. */
export function overduePending(debts: OpenDebtsDoc, nowMs: number) {
  return debts.pending.filter((p) => Date.parse(p.createdAt) <= nowMs - AWAITING_CONFIRM_AFTER_MS);
}

export function toNotificationDto(id: string, d: InboxDoc): NotificationItem {
  return { id, type: d.type, title: d.title, body: d.body, data: d.data, read: d.read, createdAt: iso(d.createdAt) };
}
