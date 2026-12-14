import { Injectable, Logger } from '@nestjs/common';
import { GroupReplica, Outbox } from '@gombill/platform';
import { Timestamp, type Transaction } from 'firebase-admin/firestore';
import {
  autoReminderAllowedByLog,
  autoReminderEnabled,
  dueAutoReminders,
  isInQuietHours,
  overduePending,
  vnd,
  type OutgoingNotification,
  type ReminderLogDoc,
} from '../domain/notification.js';
import { NotificationRepository } from '../infrastructure/notification.repository.js';
import { Notifier } from './notifier.js';

/** Cloud Scheduler 09:00 ICT → POST /internal/jobs/auto-reminders (BR-16, BR-17). */
@Injectable()
export class ReminderJobsService {
  private readonly logger = new Logger(ReminderJobsService.name);

  constructor(
    private readonly repo: NotificationRepository,
    private readonly replica: GroupReplica,
    private readonly notifier: Notifier,
    private readonly outbox: Outbox,
  ) {}

  async run(now = new Date()) {
    const nowMs = now.getTime();
    let reminders = 0;
    let awaiting = 0;

    for (const { groupId, data } of await this.repo.allOpenDebts()) {
      const directory = await this.replica.getDirectory(groupId);
      if (!directory) continue;

      for (const c of dueAutoReminders(data, nowMs)) {
        const debtor = directory.members[c.from];
        if (!debtor?.userId || debtor.status !== 'ACTIVE') continue;
        const prefs = await this.repo.getPrefs(debtor.userId);
        if (!autoReminderEnabled(prefs, groupId) || isInQuietHours(now, prefs.quietHours)) continue;

        const creditorName = directory.members[c.to]?.displayName ?? 'Thành viên';
        const sent = await this.sendOnce(`${groupId}_${c.from}_${c.to}`, nowMs, (tx) => {
          this.outbox.add(tx, 'gombill.notification.reminder_sent.v1', { groupId, from: c.to, to: c.from, kind: 'AUTO' }, { groupId });
          return [
            {
              uid: debtor.userId!,
              type: 'REMINDER',
              title: `Bạn còn khoản ${vnd(c.amount)} cần trả ${creditorName}`,
              body: `Nhóm ${directory.name} — thanh toán nhanh bằng VietQR`,
              data: { groupId },
            },
          ];
        });
        if (sent) reminders++;
      }

      for (const p of overduePending(data, nowMs)) {
        const creditor = directory.members[p.to];
        if (!creditor?.userId || creditor.status !== 'ACTIVE') continue;
        const debtorName = directory.members[p.from]?.displayName ?? 'Thành viên';
        const sent = await this.sendOnce(`awaiting_${p.settlementId}`, nowMs, () => [
          {
            uid: creditor.userId!,
            type: 'SETTLEMENT_AWAITING_CONFIRM',
            title: `${debtorName} báo đã chuyển ${vnd(p.amount)} — bạn đã nhận chưa?`,
            body: `Nhóm ${directory.name} — bấm để xác nhận`,
            data: { groupId, settlementId: p.settlementId },
          },
        ]);
        if (sent) awaiting++;
      }
    }
    this.logger.log(`Nhắc tự động: ${reminders} nhắc nợ, ${awaiting} nhắc xác nhận`);
    return { reminders, awaiting };
  }

  /** Ghi nhật ký + hộp thư trong 1 transaction (chặn gửi trùng nếu job chạy lại), push sau commit. */
  private async sendOnce(
    logKey: string,
    nowMs: number,
    build: (tx: Transaction) => OutgoingNotification[],
  ): Promise<boolean> {
    const pushes = await this.repo.runTransaction(async (tx) => {
      const log = await this.repo.getReminderLog(logKey, tx);
      if (!autoReminderAllowedByLog(log, nowMs)) return null;
      tx.set(this.repo.reminderLogRef(logKey), {
        ...(log ?? {}),
        lastAutoAt: Timestamp.fromMillis(nowMs),
        count: (log?.count ?? 0) + 1,
      } satisfies ReminderLogDoc);
      return this.notifier.writeInbox(tx, build(tx));
    });
    if (!pushes) return false;
    await this.notifier.push(pushes);
    return true;
  }
}
