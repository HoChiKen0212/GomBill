import { PubSub, type Topic } from '@google-cloud/pubsub';
import { getApps, initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore, Timestamp, type DocumentReference, type Firestore } from 'firebase-admin/firestore';

/**
 * Cố ý KHÔNG phụ thuộc @gombill/* : Firebase deploy cài package từ npm nên không hiểu `workspace:*`.
 * Hình dạng document outbox giữ khớp với backend/packages/platform/src/outbox.ts.
 */
export interface OutboxDoc {
  topic: string;
  orderingKey: string | null;
  event: { id: string; type: string; source: string; traceparent?: string; [k: string]: unknown };
  createdAt: Timestamp;
  publishedAt: Timestamp | null;
  attempts: number;
}

/** Database của 5 service (ADR-03). */
export const DATABASES = ['identity-db', 'group-db', 'expense-db', 'ledger-db', 'notification-db'] as const;
export const REGION = process.env.FUNCTION_REGION ?? 'asia-southeast1';

if (getApps().length === 0) initializeApp();
const pubsub = new PubSub();
const topics = new Map<string, Topic>();

function topic(name: string): Topic {
  let t = topics.get(name);
  if (!t) {
    t = pubsub.topic(name, { messageOrdering: true });
    topics.set(name, t);
  }
  return t;
}

export function db(databaseId: string): Firestore {
  return getFirestore(databaseId);
}

/** Thuộc tính message giúp lọc subscription theo loại sự kiện nếu cần. */
export function messageAttributes(doc: OutboxDoc): Record<string, string> {
  return {
    'ce-id': doc.event.id,
    'ce-type': doc.event.type,
    'ce-source': doc.event.source,
    ...(doc.event.traceparent ? { traceparent: doc.event.traceparent } : {}),
  };
}

/**
 * Publish một document outbox (idempotent theo publishedAt). Consumer đã khử trùng lặp theo event.id
 * nên publish lặp lại khi retry là an toàn.
 */
export async function publishOutbox(ref: DocumentReference, doc: OutboxDoc): Promise<void> {
  if (doc.publishedAt) return;
  const t = topic(doc.topic);
  try {
    await t.publishMessage({
      data: Buffer.from(JSON.stringify(doc.event)),
      attributes: messageAttributes(doc),
      ...(doc.orderingKey ? { orderingKey: doc.orderingKey } : {}),
    });
    await ref.update({ publishedAt: Timestamp.now(), attempts: FieldValue.increment(1) });
  } catch (e) {
    // Lỗi với ordering key làm Pub/Sub dừng key đó cho tới khi resume
    if (doc.orderingKey) t.resumePublishing(doc.orderingKey);
    await ref.update({ attempts: FieldValue.increment(1), lastError: String((e as Error).message ?? e) });
    throw e;
  }
}

/** Lưới an toàn: publish các outbox tạo quá 1 phút mà chưa publish (trigger lỗi/bị bỏ lỡ). */
export async function sweep(databaseId: string, olderThanMs = 60_000, limit = 200): Promise<number> {
  const snap = await db(databaseId)
    .collection('outbox')
    .where('publishedAt', '==', null)
    .where('createdAt', '<=', Timestamp.fromMillis(Date.now() - olderThanMs))
    .orderBy('createdAt', 'asc')
    .limit(limit)
    .get();
  let published = 0;
  for (const d of snap.docs) {
    try {
      await publishOutbox(d.ref, d.data() as OutboxDoc);
      published++;
    } catch {
      // đã ghi lastError; lần quét sau thử lại
    }
  }
  return published;
}
