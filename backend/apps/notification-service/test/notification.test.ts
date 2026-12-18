import { DEFAULT_NOTIFICATION_PREFERENCES } from '@gombill/contracts';
import { Timestamp } from 'firebase-admin/firestore';
import { describe, expect, it } from 'vitest';
import {
  autoReminderAllowedByLog,
  autoReminderEnabled,
  dueAutoReminders,
  isInQuietHours,
  manualReminderWaitMs,
  overduePending,
  settlementRequestedTitle,
  type OpenDebtsDoc,
} from '../src/domain/notification.js';

const DAY = 24 * 3_600_000;
const now = Date.parse('2026-12-14T02:00:00Z'); // 09:00 giờ Việt Nam

describe('BR-15 — nhắc thủ công', () => {
  it('1 lần / cặp / 24 giờ', () => {
    expect(manualReminderWaitMs(null, now)).toBe(0);
    expect(manualReminderWaitMs({ lastManualAt: Timestamp.fromMillis(now - 3_600_000), count: 1 }, now)).toBe(23 * 3_600_000);
    expect(manualReminderWaitMs({ lastManualAt: Timestamp.fromMillis(now - DAY), count: 1 }, now)).toBe(0);
  });
});

describe('BR-16 — nhắc tự động', () => {
  const debts: OpenDebtsDoc = {
    version: 3,
    suggestions: [
      { from: 'B', to: 'A', amount: 200_000 },
      { from: 'C', to: 'A', amount: 500 },
      { from: 'D', to: 'A', amount: 50_000 },
    ],
    debtSince: {
      B: new Date(now - 4 * DAY).toISOString(),
      C: new Date(now - 10 * DAY).toISOString(),
      D: new Date(now - DAY).toISOString(),
    },
    pending: [
      { settlementId: 'S1', from: 'E', to: 'A', amount: 1000, createdAt: new Date(now - 2 * DAY).toISOString() },
      { settlementId: 'S2', from: 'F', to: 'A', amount: 1000, createdAt: new Date(now - 3_600_000).toISOString() },
    ],
  };

  it('chỉ nhắc nợ ≥ 1.000đ và tồn tại ≥ 3 ngày', () => {
    expect(dueAutoReminders(debts, now)).toEqual([{ from: 'B', to: 'A', amount: 200_000 }]);
  });

  it('lặp lại tối đa mỗi 3 ngày', () => {
    expect(autoReminderAllowedByLog(null, now)).toBe(true);
    expect(autoReminderAllowedByLog({ lastAutoAt: Timestamp.fromMillis(now - 2 * DAY), count: 1 }, now)).toBe(false);
    expect(autoReminderAllowedByLog({ lastAutoAt: Timestamp.fromMillis(now - 3 * DAY), count: 1 }, now)).toBe(true);
  });

  it('tắt theo nhóm', () => {
    const prefs = { ...DEFAULT_NOTIFICATION_PREFERENCES, autoReminder: { default: true, byGroup: { g1: false } } };
    expect(autoReminderEnabled(prefs, 'g1')).toBe(false);
    expect(autoReminderEnabled(prefs, 'g2')).toBe(true);
  });

  it('giờ yên tĩnh 22:00–08:00 theo giờ Việt Nam', () => {
    const q = DEFAULT_NOTIFICATION_PREFERENCES.quietHours;
    expect(isInQuietHours(new Date('2026-12-14T02:00:00Z'), q)).toBe(false); // 09:00
    expect(isInQuietHours(new Date('2026-12-14T15:30:00Z'), q)).toBe(true); // 22:30
    expect(isInQuietHours(new Date('2026-12-13T23:00:00Z'), q)).toBe(true); // 06:00
    expect(isInQuietHours(new Date('2026-12-14T01:00:00Z'), q)).toBe(false); // 08:00
  });

  it('BR-17 — tất toán chờ quá 24 giờ', () => {
    expect(overduePending(debts, now).map((p) => p.settlementId)).toEqual(['S1']);
  });
});

describe('BR-12 — câu chữ thông báo tất toán chờ xác nhận', () => {
  it('VietQR nói chuyển khoản, tiền mặt không nhắc chuyển khoản', () => {
    expect(settlementRequestedTitle('An', 150_000, 'VIETQR')).toContain('chuyển khoản');
    const cash = settlementRequestedTitle('An', 150_000, 'CASH');
    expect(cash).toContain('tiền mặt');
    expect(cash).not.toMatch(/chuyển khoản|VietQR/i);
  });
});
