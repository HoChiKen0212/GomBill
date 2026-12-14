import { Inject, Injectable } from '@nestjs/common';
import {
  topicForEventType,
  type CloudEvent,
  type EventPayload,
  type EventType,
} from '@gombill/contracts';
import { Timestamp, type Firestore, type Transaction } from 'firebase-admin/firestore';
import type { ServiceConfig } from './config.js';
import { outgoingTraceparent } from './context.js';
import { ulid } from './ids.js';
import { FIRESTORE, SERVICE_CONFIG } from './tokens.js';

export interface OutboxDoc {
  topic: string;
  orderingKey: string | null;
  event: CloudEvent;
  createdAt: Timestamp;
  publishedAt: Timestamp | null;
  attempts: number;
  /** outbox-relay đặt khi publish xong (publishedAt + 7 ngày); Firestore TTL dọn sau mốc này. */
  expireAt?: Timestamp;
}

/**
 * Transactional Outbox (BE-01 mục 4.3): ghi sự kiện vào `outbox/{eventId}` trong CÙNG transaction với
 * aggregate. outbox-relay (Cloud Functions) publish lên Pub/Sub, ordering key = groupId.
 */
@Injectable()
export class Outbox {
  constructor(
    @Inject(FIRESTORE) private readonly db: Firestore,
    @Inject(SERVICE_CONFIG) private readonly config: ServiceConfig,
  ) {}

  add<T extends EventType>(
    tx: Transaction,
    type: T,
    data: EventPayload<T>,
    opts: { groupId?: string; subject?: string } = {},
  ): CloudEvent<T> {
    const id = ulid();
    const traceparent = outgoingTraceparent();
    const event: CloudEvent<T> = {
      specversion: '1.0',
      id,
      type,
      source: `/services/${this.config.serviceName}`,
      ...(opts.subject ? { subject: opts.subject } : {}),
      time: new Date().toISOString(),
      datacontenttype: 'application/json',
      ...(opts.groupId ? { groupid: opts.groupId } : {}),
      ...(traceparent ? { traceparent } : {}),
      data,
    };
    const doc: OutboxDoc = {
      topic: topicForEventType(type),
      orderingKey: opts.groupId ?? null,
      event: event as CloudEvent,
      createdAt: Timestamp.now(),
      publishedAt: null,
      attempts: 0,
    };
    tx.create(this.db.collection('outbox').doc(id), doc);
    return event;
  }
}
