import {
  Body,
  Controller,
  HttpCode,
  Inject,
  Injectable,
  Logger,
  Post,
  UseGuards,
} from '@nestjs/common';
import { parseCloudEvent, type CloudEvent, type EventType } from '@gombill/contracts';
import { Timestamp, type Firestore, type Transaction } from 'firebase-admin/firestore';
import { ZodError } from 'zod';
import { InternalAuthGuard } from './auth.js';
import { patchContext, traceIdFromHeaders } from './context.js';
import { AppError } from './errors.js';
import { DAY_MS } from './time.js';
import { FIRESTORE } from './tokens.js';

export type EventHandler<T extends EventType = EventType> = (event: CloudEvent<T>) => Promise<void>;

/** Bảng định tuyến type → handler. Service đăng ký handler trong onModuleInit. */
@Injectable()
export class EventDispatcher {
  private readonly logger = new Logger('EventDispatcher');
  private readonly handlers = new Map<EventType, EventHandler[]>();

  on<T extends EventType>(type: T | T[], handler: EventHandler<T>): void {
    for (const t of Array.isArray(type) ? type : [type]) {
      const list = this.handlers.get(t) ?? [];
      list.push(handler as EventHandler);
      this.handlers.set(t, list);
    }
  }

  async dispatch(event: CloudEvent): Promise<void> {
    const list = this.handlers.get(event.type);
    if (!list?.length) {
      this.logger.debug(`Bỏ qua sự kiện ${event.type} (không có handler)`);
      return;
    }
    for (const h of list) await h(event);
  }
}

/**
 * Consumer idempotent: chạy `fn` và ghi `processedEvents/{eventId}` trong CÙNG transaction.
 * Sự kiện đã xử lý → bỏ qua, trả về false. `processedEvents` có TTL 7 ngày trên `expireAt`.
 * Lưu ý Firestore: mọi lệnh đọc trong `fn` phải đứng trước mọi lệnh ghi.
 */
export async function processOnce(
  db: Firestore,
  eventId: string,
  fn: (tx: Transaction) => Promise<void>,
): Promise<boolean> {
  return db.runTransaction(async (tx) => {
    const ref = db.collection('processedEvents').doc(eventId);
    if ((await tx.get(ref)).exists) return false;
    await fn(tx);
    tx.create(ref, { processedAt: Timestamp.now(), expireAt: Timestamp.fromMillis(Date.now() + 7 * DAY_MS) });
    return true;
  });
}

interface PubSubPushBody {
  message?: { data?: string; messageId?: string; attributes?: Record<string, string> };
  subscription?: string;
}

/** Giải mã body Pub/Sub push (hoặc CloudEvent JSON trực tiếp khi thử ở local). */
export function decodePushBody(body: unknown): CloudEvent | null {
  const b = body as PubSubPushBody & { specversion?: string };
  if (b?.specversion) return parseCloudEvent(b);
  const data = b?.message?.data;
  if (!data) throw new AppError('VALIDATION_FAILED', 'Body không phải Pub/Sub push message');
  return parseCloudEvent(JSON.parse(Buffer.from(data, 'base64').toString('utf8')));
}

/**
 * POST /internal/events — đích của mọi Pub/Sub push subscription (OIDC).
 * 2xx = ack. Lỗi xử lý → 5xx → Pub/Sub thử lại → dead-letter sau 5 lần.
 * Payload sai schema → 400 (cũng vào DLQ để điều tra).
 */
@Controller('internal')
@UseGuards(InternalAuthGuard)
export class InternalEventsController {
  private readonly logger = new Logger('InternalEvents');

  constructor(@Inject(EventDispatcher) private readonly dispatcher: EventDispatcher) {}

  @Post('events')
  @HttpCode(204)
  async receive(@Body() body: unknown): Promise<void> {
    let event: CloudEvent | null;
    try {
      event = decodePushBody(body);
    } catch (e) {
      if (e instanceof ZodError || e instanceof SyntaxError) {
        this.logger.error(`Sự kiện sai schema: ${(e as Error).message}`);
        throw new AppError('VALIDATION_FAILED', 'Sự kiện sai schema');
      }
      throw e;
    }
    if (!event) return;
    const traceId = event.traceparent ? traceIdFromHeaders({ traceparent: event.traceparent }) : undefined;
    patchContext({ eventId: event.id, ...(event.groupid ? { groupId: event.groupid } : {}), ...(traceId ? { traceId } : {}) });
    await this.dispatcher.dispatch(event);
  }
}

/** Phải có Firestore để dùng processOnce trong handler — tiện ích inject cho class handler. */
export const InjectFirestore = () => Inject(FIRESTORE);
