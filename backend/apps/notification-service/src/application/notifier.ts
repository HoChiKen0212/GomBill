import { Injectable, Logger } from '@nestjs/common';
import { ulid } from '@gombill/platform';
import { Timestamp, type Transaction } from 'firebase-admin/firestore';
import { INBOX_RETENTION_MS, type InboxDoc, type OutgoingNotification } from '../domain/notification.js';
import { ExpoPushClient } from '../infrastructure/expo-push.client.js';
import { NotificationRepository } from '../infrastructure/notification.repository.js';

/**
 * Mỗi thông báo = một mục hộp thư (ghi trong transaction, kênh dự phòng) + push Expo (gửi SAU khi commit).
 * `data` của push giống `data` của mục hộp thư (docs/04 mục 3), kèm `notificationId`.
 */
@Injectable()
export class Notifier {
  private readonly logger = new Logger(Notifier.name);

  constructor(
    private readonly repo: NotificationRepository,
    private readonly expo: ExpoPushClient,
  ) {}

  /** Ghi hộp thư trong transaction; trả về danh sách cần push sau commit. */
  writeInbox(tx: Transaction, items: OutgoingNotification[]): OutgoingNotification[] {
    const now = Timestamp.now();
    const expireAt = Timestamp.fromMillis(now.toMillis() + INBOX_RETENTION_MS);
    return items.map((n) => {
      const id = ulid();
      const doc: InboxDoc = { type: n.type, title: n.title, body: n.body, data: { ...n.data, type: n.type }, read: false, createdAt: now, expireAt };
      tx.create(this.repo.inboxCol(n.uid).doc(id), doc);
      return { ...n, data: { ...doc.data, notificationId: id } };
    });
  }

  /** Gửi push tới mọi thiết bị của người nhận; xóa token DeviceNotRegistered. Lỗi push không làm hỏng nghiệp vụ. */
  async push(items: OutgoingNotification[]): Promise<void> {
    if (items.length === 0) return;
    try {
      const devices = await this.repo.devicesOf([...new Set(items.map((i) => i.uid))]);
      const messages = items.flatMap((n) =>
        devices.filter((d) => d.data.uid === n.uid).map((d) => ({ to: d.data.expoPushToken, title: n.title, body: n.body, data: n.data })),
      );
      const result = await this.expo.send(messages);
      if (result.invalidTokens.length) await this.repo.deleteDevicesByToken(result.invalidTokens);
    } catch (e) {
      this.logger.error(`Gửi push thất bại: ${(e as Error).message}`);
    }
  }
}
