import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Không nối Pub/Sub hay Firebase thật: thay bằng bản giả trước khi import relay.ts
const publishMessage = vi.fn(async (_msg: unknown) => 'msg-1');
const resumePublishing = vi.fn();
vi.mock('@google-cloud/pubsub', () => ({
  PubSub: class {
    topic() {
      return { publishMessage, resumePublishing };
    }
  },
}));
vi.mock('firebase-admin/app', () => ({ getApps: () => [{}], initializeApp: vi.fn() }));

const { OUTBOX_RETENTION_MS, publishOutbox } = await import('../src/relay.js');
type OutboxDoc = Parameters<typeof publishOutbox>[1];

const DAY = 86_400_000;

function outboxDoc(overrides: Partial<OutboxDoc> = {}): OutboxDoc {
  return {
    topic: 'group.events',
    orderingKey: 'grp_1',
    event: { id: 'evt_1', type: 'gombill.group.created.v1', source: '/services/group' },
    createdAt: Timestamp.fromMillis(Date.parse('2026-12-14T02:00:00Z')),
    publishedAt: null,
    attempts: 0,
    ...overrides,
  };
}

function fakeRef() {
  const updates: Record<string, unknown>[] = [];
  return { updates, ref: { update: vi.fn(async (data: Record<string, unknown>) => void updates.push(data)) } };
}

beforeEach(() => {
  publishMessage.mockReset().mockResolvedValue('msg-1');
  resumePublishing.mockReset();
});

describe('K1 — outbox đã publish có expireAt để TTL dọn', () => {
  it('OUTBOX_RETENTION_MS = 7 ngày', () => {
    expect(OUTBOX_RETENTION_MS).toBe(7 * DAY);
  });

  it('publish thành công: đặt publishedAt và expireAt = publishedAt + 7 ngày', async () => {
    const { ref, updates } = fakeRef();
    await publishOutbox(ref as never, outboxDoc());

    expect(publishMessage).toHaveBeenCalledTimes(1);
    expect(updates).toHaveLength(1);
    const u = updates[0]! as { publishedAt: Timestamp; expireAt: Timestamp; attempts: unknown };
    expect(u.publishedAt).toBeInstanceOf(Timestamp);
    expect(u.expireAt.toMillis() - u.publishedAt.toMillis()).toBe(7 * DAY);
    expect(u.attempts).toEqual(FieldValue.increment(1));
  });

  it('publish lỗi: KHÔNG đặt expireAt, outbox được giữ để quét lại', async () => {
    publishMessage.mockRejectedValueOnce(new Error('pubsub down'));
    const { ref, updates } = fakeRef();

    await expect(publishOutbox(ref as never, outboxDoc())).rejects.toThrow('pubsub down');

    expect(updates).toHaveLength(1);
    expect(updates[0]).not.toHaveProperty('expireAt');
    expect(updates[0]).not.toHaveProperty('publishedAt');
    expect(updates[0]).toMatchObject({ lastError: 'pubsub down' });
    expect(resumePublishing).toHaveBeenCalledWith('grp_1');
  });

  it('outbox đã publish trước đó: không publish lại, không ghi gì', async () => {
    const { ref, updates } = fakeRef();
    await publishOutbox(ref as never, outboxDoc({ publishedAt: Timestamp.now() }));
    expect(publishMessage).not.toHaveBeenCalled();
    expect(updates).toHaveLength(0);
  });
});
