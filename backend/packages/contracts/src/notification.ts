import { z } from 'zod';
import { Id, IsoDateTime, paginated } from './common.js';

export const RegisterDeviceRequest = z.object({
  expoPushToken: z.string().regex(/^(Exponent|Expo)PushToken\[.+\]$/, 'Expo push token không hợp lệ'),
  platform: z.enum(['android', 'ios']),
  appVersion: z.string().max(30),
});
export type RegisterDeviceRequest = z.infer<typeof RegisterDeviceRequest>;

export const CreateReminderRequest = z.object({ toMemberId: Id });
export type CreateReminderRequest = z.infer<typeof CreateReminderRequest>;
export const ReminderResponse = z.object({ sentAt: IsoDateTime, nextAllowedAt: IsoDateTime });

/** docs/04 mục 3 */
export const NotificationType = z.enum([
  'EXPENSE_CREATED',
  'EXPENSE_UPDATED',
  'EXPENSE_DELETED',
  'SETTLEMENT_REQUESTED',
  'SETTLEMENT_CONFIRMED',
  'SETTLEMENT_REJECTED',
  'SETTLEMENT_CANCELLED',
  'SETTLEMENT_AWAITING_CONFIRM',
  'REMINDER',
  'MEMBER_ADDED',
]);
export type NotificationType = z.infer<typeof NotificationType>;

export const NotificationItem = z.object({
  id: Id,
  type: NotificationType,
  title: z.string(),
  body: z.string(),
  /** Luôn có `type`, `groupId`; kèm `expenseId` hoặc `settlementId` tùy loại. */
  data: z.record(z.string(), z.string()),
  read: z.boolean(),
  createdAt: IsoDateTime,
});
export type NotificationItem = z.infer<typeof NotificationItem>;
export const NotificationList = paginated(NotificationItem);

export const MarkReadRequest = z.union([
  z.object({ ids: z.array(Id).min(1).max(500) }),
  z.object({ all: z.literal(true) }),
]);
export type MarkReadRequest = z.infer<typeof MarkReadRequest>;

const HHmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export const NotificationPreferences = z.object({
  autoReminder: z.object({
    default: z.boolean(),
    byGroup: z.record(z.string(), z.boolean()),
  }),
  quietHours: z.object({ start: HHmm, end: HHmm }),
});
export type NotificationPreferences = z.infer<typeof NotificationPreferences>;

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  autoReminder: { default: true, byGroup: {} },
  quietHours: { start: '22:00', end: '08:00' },
};
