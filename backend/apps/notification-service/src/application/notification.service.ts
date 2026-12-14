import { Injectable } from '@nestjs/common';
import type {
  MarkReadRequest,
  NotificationPreferences,
  PaginationQuery,
  RegisterDeviceRequest,
} from '@gombill/contracts';
import { AppError, GroupReplica, Outbox, type AuthUser } from '@gombill/platform';
import { Timestamp } from 'firebase-admin/firestore';
import { manualReminderWaitMs, toNotificationDto, vnd, type DeviceDoc, type ReminderLogDoc } from '../domain/notification.js';
import { NotificationRepository } from '../infrastructure/notification.repository.js';
import { Notifier } from './notifier.js';

@Injectable()
export class NotificationService {
  constructor(
    private readonly repo: NotificationRepository,
    private readonly replica: GroupReplica,
    private readonly notifier: Notifier,
    private readonly outbox: Outbox,
  ) {}

  async registerDevice(user: AuthUser, installationId: string, body: RegisterDeviceRequest) {
    const doc: DeviceDoc = { uid: user.uid, ...body, lastSeenAt: Timestamp.now() };
    await this.repo.deviceRef(installationId).set(doc);
    return { ok: true as const };
  }

  async unregisterDevice(user: AuthUser, installationId: string): Promise<void> {
    await this.repo.runTransaction(async (tx) => {
      const snap = await tx.get(this.repo.deviceRef(installationId));
      if (snap.exists && (snap.data() as DeviceDoc).uid === user.uid) tx.delete(snap.ref);
    });
  }

  async listInbox(user: AuthUser, page: PaginationQuery) {
    const r = await this.repo.listInbox(user.uid, page.limit, page.cursor);
    return { items: r.items.map((i) => toNotificationDto(i.id, i.data)), nextCursor: r.nextCursor };
  }

  async markRead(user: AuthUser, body: MarkReadRequest) {
    const col = this.repo.inboxCol(user.uid);
    const refs =
      'all' in body
        ? (await col.where('read', '==', false).get()).docs.map((d) => d.ref)
        : body.ids.map((id) => col.doc(id));
    for (let i = 0; i < refs.length; i += 400) {
      const batch = this.repo.db.batch();
      for (const ref of refs.slice(i, i + 400)) batch.set(ref, { read: true }, { merge: true });
      await batch.commit();
    }
    return { ok: true as const };
  }

  getPreferences(user: AuthUser): Promise<NotificationPreferences> {
    return this.repo.getPrefs(user.uid);
  }

  async putPreferences(user: AuthUser, prefs: NotificationPreferences): Promise<NotificationPreferences> {
    await this.repo.prefsRef(user.uid).set(prefs);
    return prefs;
  }

  /** POST reminders — BR-15: chủ nợ nhắc người nợ, tối đa 1 lần / cặp / 24 giờ. */
  async sendManualReminder(user: AuthUser, groupId: string, toMemberId: string) {
    const nowMs = Date.now();
    const pushes = await this.repo.runTransaction(async (tx) => {
      const m = await this.replica.requireMember(groupId, user.uid, tx);
      const debts = await this.repo.getOpenDebts(groupId, tx);
      const logKey = `${groupId}_${toMemberId}_${m.memberId}`;
      const log = await this.repo.getReminderLog(logKey, tx);

      const debt = debts?.suggestions.find((s) => s.from === toMemberId && s.to === m.memberId);
      if (!debt) throw new AppError('INVALID_STATE', 'Người này hiện không nợ bạn');
      const debtor = m.directory.members[toMemberId];
      if (!debtor?.userId || debtor.status !== 'ACTIVE') throw new AppError('INVALID_STATE', 'Khách chưa có tài khoản nên không nhận được nhắc nợ');
      const wait = manualReminderWaitMs(log, nowMs);
      if (wait > 0) {
        throw new AppError('RATE_LIMITED', 'Mỗi người chỉ được nhắc 1 lần trong 24 giờ', {
          headers: { 'Retry-After': String(Math.ceil(wait / 1000)) },
        });
      }

      tx.set(this.repo.reminderLogRef(logKey), {
        ...(log ?? {}),
        lastManualAt: Timestamp.fromMillis(nowMs),
        count: (log?.count ?? 0) + 1,
      } satisfies ReminderLogDoc);
      this.outbox.add(tx, 'gombill.notification.reminder_sent.v1', { groupId, from: m.memberId, to: toMemberId, kind: 'MANUAL' }, { groupId });
      return this.notifier.writeInbox(tx, [
        {
          uid: debtor.userId,
          type: 'REMINDER',
          title: `${m.member.displayName} nhắc bạn khoản ${vnd(debt.amount)}`,
          body: `Nhóm ${m.directory.name} — bấm để thanh toán`,
          data: { groupId },
        },
      ]);
    });
    await this.notifier.push(pushes);
    return {
      sentAt: new Date(nowMs).toISOString(),
      nextAllowedAt: new Date(nowMs + 24 * 3_600_000).toISOString(),
    };
  }
}
