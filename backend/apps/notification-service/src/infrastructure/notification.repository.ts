import { Inject, Injectable } from '@nestjs/common';
import { DEFAULT_NOTIFICATION_PREFERENCES, type NotificationPreferences } from '@gombill/contracts';
import { FIRESTORE } from '@gombill/platform';
import type { Firestore, Transaction } from 'firebase-admin/firestore';
import type { DeviceDoc, InboxDoc, OpenDebtsDoc, ReminderLogDoc } from '../domain/notification.js';

@Injectable()
export class NotificationRepository {
  constructor(@Inject(FIRESTORE) readonly db: Firestore) {}

  deviceRef(installationId: string) {
    return this.db.collection('devices').doc(installationId);
  }
  inboxCol(uid: string) {
    return this.db.collection('users').doc(uid).collection('inbox');
  }
  prefsRef(uid: string) {
    return this.db.collection('preferences').doc(uid);
  }
  openDebtsRef(groupId: string) {
    return this.db.collection('openDebts').doc(groupId);
  }
  reminderLogRef(key: string) {
    return this.db.collection('reminderLog').doc(key);
  }

  runTransaction<T>(fn: (tx: Transaction) => Promise<T>): Promise<T> {
    return this.db.runTransaction(fn);
  }

  async devicesOf(uids: string[]): Promise<{ id: string; data: DeviceDoc }[]> {
    const out: { id: string; data: DeviceDoc }[] = [];
    // Firestore `in` tối đa 30 giá trị
    for (let i = 0; i < uids.length; i += 30) {
      const snap = await this.db.collection('devices').where('uid', 'in', uids.slice(i, i + 30)).get();
      out.push(...snap.docs.map((d) => ({ id: d.id, data: d.data() as DeviceDoc })));
    }
    return out;
  }

  async deleteDevicesByToken(tokens: string[]): Promise<void> {
    for (let i = 0; i < tokens.length; i += 30) {
      const snap = await this.db.collection('devices').where('expoPushToken', 'in', tokens.slice(i, i + 30)).get();
      await Promise.all(snap.docs.map((d) => d.ref.delete()));
    }
  }

  async getPrefs(uid: string, tx?: Transaction): Promise<NotificationPreferences> {
    const snap = tx ? await tx.get(this.prefsRef(uid)) : await this.prefsRef(uid).get();
    return snap.exists ? (snap.data() as NotificationPreferences) : DEFAULT_NOTIFICATION_PREFERENCES;
  }

  /** Khi xóa tài khoản: thiết bị, tùy chọn nhắc nợ và toàn bộ hộp thư `users/{uid}/inbox`. */
  async deleteUserData(uid: string): Promise<void> {
    const devices = await this.devicesOf([uid]);
    await Promise.all([
      ...devices.map((d) => this.deviceRef(d.id).delete()),
      this.prefsRef(uid).delete(),
      this.db.recursiveDelete(this.inboxCol(uid)),
    ]);
  }

  async getOpenDebts(groupId: string, tx?: Transaction): Promise<OpenDebtsDoc | null> {
    const snap = tx ? await tx.get(this.openDebtsRef(groupId)) : await this.openDebtsRef(groupId).get();
    return snap.exists ? (snap.data() as OpenDebtsDoc) : null;
  }

  async allOpenDebts(): Promise<{ groupId: string; data: OpenDebtsDoc }[]> {
    const snap = await this.db.collection('openDebts').get();
    return snap.docs.map((d) => ({ groupId: d.id, data: d.data() as OpenDebtsDoc }));
  }

  async getReminderLog(key: string, tx?: Transaction): Promise<ReminderLogDoc | null> {
    const snap = tx ? await tx.get(this.reminderLogRef(key)) : await this.reminderLogRef(key).get();
    return snap.exists ? (snap.data() as ReminderLogDoc) : null;
  }

  async listInbox(uid: string, limit: number, cursor?: string) {
    let q = this.inboxCol(uid).orderBy('createdAt', 'desc').limit(limit + 1);
    if (cursor) {
      const after = await this.inboxCol(uid).doc(cursor).get();
      if (after.exists) q = q.startAfter(after);
    }
    const snap = await q.get();
    const docs = snap.docs.slice(0, limit);
    return {
      items: docs.map((d) => ({ id: d.id, data: d.data() as InboxDoc })),
      nextCursor: snap.docs.length > limit ? docs.at(-1)!.id : null,
    };
  }
}
