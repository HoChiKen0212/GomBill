import { logger } from 'firebase-functions';
import { onDocumentCreated } from 'firebase-functions/v2/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { DATABASES, publishOutbox, REGION, sweep, type OutboxDoc } from './relay.js';

/** Một trigger cho mỗi database: outbox/{eventId} mới → publish. Lỗi → Functions retry. */
const trigger = (database: (typeof DATABASES)[number]) =>
  onDocumentCreated({ document: 'outbox/{eventId}', database, region: REGION, retry: true }, async (event) => {
    const snap = event.data;
    if (!snap) return;
    await publishOutbox(snap.ref, snap.data() as OutboxDoc);
  });

export const relayIdentity = trigger('identity-db');
export const relayGroup = trigger('group-db');
export const relayExpense = trigger('expense-db');
export const relayLedger = trigger('ledger-db');
export const relayNotification = trigger('notification-db');

/** Quét outbox chưa publish mỗi 5 phút (BE-01 mục 4.3). */
export const sweepOutbox = onSchedule({ schedule: 'every 5 minutes', region: REGION, timeZone: 'Asia/Ho_Chi_Minh' }, async () => {
  for (const database of DATABASES) {
    const n = await sweep(database);
    if (n > 0) logger.warn(`Outbox sweep: đã publish bù ${n} sự kiện từ ${database}`);
  }
});
