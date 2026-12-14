import { z } from 'zod';
import { Id, IsoDateTime, Money, SignedMoney, Version } from './common.js';
import { MemberRole, MemberStatus } from './group.js';
import { SplitRow } from './expense.js';
import { PendingItem, SettlementMethod, Transfer } from './ledger.js';

/** Mỗi service một topic cho sự kiện của mình (BE-01 mục 4.2). */
export const TOPICS = {
  identity: 'identity.events',
  group: 'group.events',
  expense: 'expense.events',
  ledger: 'ledger.events',
  notification: 'notification.events',
} as const;
export type ServiceName = keyof typeof TOPICS;
export type TopicName = (typeof TOPICS)[ServiceName];
export const SERVICE_NAMES = Object.keys(TOPICS) as ServiceName[];

/** Topic mà mỗi service đăng ký nhận (ma trận phát/nhận — BE-02 mục 2.3). */
export const SUBSCRIPTIONS: Record<ServiceName, TopicName[]> = {
  identity: [],
  group: [TOPICS.identity, TOPICS.ledger],
  expense: [TOPICS.group],
  ledger: [TOPICS.identity, TOPICS.group, TOPICS.expense],
  notification: [TOPICS.identity, TOPICS.group, TOPICS.expense, TOPICS.ledger],
};

// ---------- Payload ----------

/**
 * Ảnh chụp toàn bộ thành viên — mọi sự kiện group.* đều mang theo để consumer GHI ĐÈ bản sao
 * (groupAccess, memberDirectory) thay vì cộng/trừ.
 */
export const MemberSnapshot = z.object({
  userId: z.string().nullable(),
  displayName: z.string(),
  role: MemberRole,
  status: MemberStatus,
  order: z.int().min(0),
});
export type MemberSnapshot = z.infer<typeof MemberSnapshot>;

const GroupSnapshot = {
  groupId: Id,
  name: z.string(),
  archived: z.boolean(),
  version: Version,
  memberUids: z.array(z.string()),
  members: z.record(z.string(), MemberSnapshot),
};

const ExpensePayload = z.object({
  groupId: Id,
  expenseId: Id,
  version: Version,
  title: z.string(),
  totalAmount: Money,
  paidBy: Id,
  splits: z.array(SplitRow),
  createdBy: Id,
  updatedBy: Id,
});

export const EventData = {
  'gombill.user.registered.v1': z.object({ uid: z.string(), fullName: z.string() }),
  'gombill.user.profile_updated.v1': z.object({
    uid: z.string(),
    fullName: z.string(),
    avatarPath: z.string().nullable(),
  }),
  'gombill.user.payment_account_updated.v1': z.object({
    uid: z.string(),
    bankBin: z.string().nullable(),
    bankShortName: z.string().nullable(),
    accountNumber: z.string().nullable(),
    accountName: z.string().nullable(),
  }),
  'gombill.user.deleted.v1': z.object({ uid: z.string() }),

  'gombill.group.created.v1': z.object({ ...GroupSnapshot }),
  'gombill.group.updated.v1': z.object({ ...GroupSnapshot }),
  'gombill.group.archived.v1': z.object({ ...GroupSnapshot }),
  'gombill.group.member_joined.v1': z.object({
    ...GroupSnapshot,
    memberId: Id,
    userId: z.string(),
    displayName: z.string(),
  }),
  'gombill.group.guest_added.v1': z.object({ ...GroupSnapshot, memberId: Id, displayName: z.string() }),
  'gombill.group.guest_claimed.v1': z.object({ ...GroupSnapshot, memberId: Id, userId: z.string() }),
  'gombill.group.member_updated.v1': z.object({ ...GroupSnapshot, memberId: Id }),
  'gombill.group.member_removed.v1': z.object({ ...GroupSnapshot, memberId: Id, userId: z.string().nullable() }),

  'gombill.expense.created.v1': ExpensePayload,
  'gombill.expense.updated.v1': ExpensePayload.extend({ previousVersion: Version }),
  'gombill.expense.deleted.v1': z.object({
    groupId: Id,
    expenseId: Id,
    version: Version,
    title: z.string(),
    deletedBy: Id,
    participantIds: z.array(Id),
  }),

  'gombill.settlement.requested.v1': z.object({
    groupId: Id,
    settlementId: Id,
    from: Id,
    to: Id,
    amount: Money,
    method: SettlementMethod,
  }),
  'gombill.settlement.confirmed.v1': z.object({
    groupId: Id,
    settlementId: Id,
    from: Id,
    to: Id,
    amount: Money,
    method: SettlementMethod,
    recordedBy: z.string().nullable(),
  }),
  'gombill.settlement.rejected.v1': z.object({
    groupId: Id,
    settlementId: Id,
    from: Id,
    to: Id,
    amount: Money,
    reason: z.string(),
  }),
  'gombill.settlement.cancelled.v1': z.object({ groupId: Id, settlementId: Id, from: Id, to: Id, amount: Money }),
  'gombill.ledger.balances_updated.v1': z.object({
    groupId: Id,
    version: z.int().min(0),
    net: z.record(z.string(), SignedMoney),
    suggestions: z.array(Transfer),
    debtSince: z.record(z.string(), IsoDateTime),
    pending: z.array(PendingItem),
  }),
  'gombill.ledger.member_balance_changed.v1': z.object({
    groupId: Id,
    memberId: Id,
    net: SignedMoney,
    hasPending: z.boolean(),
  }),

  'gombill.notification.reminder_sent.v1': z.object({
    groupId: Id,
    from: Id,
    to: Id,
    kind: z.enum(['MANUAL', 'AUTO']),
  }),
} as const;

export type EventType = keyof typeof EventData;
export type EventPayload<T extends EventType> = z.infer<(typeof EventData)[T]>;
export const EVENT_TYPES = Object.keys(EventData) as EventType[];

/** Topic của mỗi loại sự kiện, suy ra từ tiền tố (user → identity, settlement → ledger). */
export function topicForEventType(type: EventType): TopicName {
  const entity = type.split('.')[1];
  switch (entity) {
    case 'user':
      return TOPICS.identity;
    case 'group':
      return TOPICS.group;
    case 'expense':
      return TOPICS.expense;
    case 'settlement':
    case 'ledger':
      return TOPICS.ledger;
    case 'notification':
      return TOPICS.notification;
    default:
      throw new Error(`Không xác định được topic cho ${type}`);
  }
}

// ---------- Envelope (CloudEvents 1.0) ----------

export interface CloudEvent<T extends EventType = EventType> {
  specversion: '1.0';
  /** ULID — dùng để khử trùng lặp */
  id: string;
  type: T;
  source: `/services/${ServiceName}`;
  subject?: string;
  time: string;
  datacontenttype: 'application/json';
  /** extension — cũng là ordering key */
  groupid?: string;
  traceparent?: string;
  data: EventPayload<T>;
}

export const CloudEventEnvelope = z.object({
  specversion: z.literal('1.0'),
  id: z.string().min(1),
  type: z.string(),
  source: z.string(),
  subject: z.string().optional(),
  time: IsoDateTime,
  datacontenttype: z.literal('application/json'),
  groupid: z.string().optional(),
  traceparent: z.string().optional(),
  data: z.unknown(),
});

/** Kiểm tra envelope + payload theo đúng schema của loại sự kiện. Loại lạ → null (consumer bỏ qua). */
export function parseCloudEvent(raw: unknown): CloudEvent | null {
  const env = CloudEventEnvelope.parse(raw);
  if (!(env.type in EventData)) return null;
  const type = env.type as EventType;
  const data = EventData[type].parse(env.data);
  return { ...env, type, data } as CloudEvent;
}
