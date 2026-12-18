import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import type { CloudEvent, EventType } from '@gombill/contracts';
import {
  EventDispatcher,
  FIRESTORE,
  GroupReplica,
  processOnce,
  type MemberDirectoryDoc,
} from '@gombill/platform';
import type { Firestore, Transaction } from 'firebase-admin/firestore';
import { Notifier } from '../application/notifier.js';
import { settlementRequestedTitle, vnd, type OpenDebtsDoc, type OutgoingNotification } from '../domain/notification.js';
import { NotificationRepository } from '../infrastructure/notification.repository.js';

const GROUP_EVENTS: EventType[] = [
  'gombill.group.created.v1',
  'gombill.group.updated.v1',
  'gombill.group.archived.v1',
  'gombill.group.member_joined.v1',
  'gombill.group.guest_added.v1',
  'gombill.group.guest_claimed.v1',
  'gombill.group.member_updated.v1',
  'gombill.group.member_removed.v1',
];

const nameOf = (d: MemberDirectoryDoc, memberId: string) => d.members[memberId]?.displayName ?? 'Thành viên';
const uidOf = (d: MemberDirectoryDoc, memberId: string) => {
  const m = d.members[memberId];
  return m?.status === 'ACTIVE' ? m.userId : null;
};

/**
 * notification-service là "người nghe" thuần túy: quyết định gửi gì cho ai từ sự kiện nghiệp vụ
 * (docs/04 mục 3), dựng projection openDebts cho nhắc nợ tự động.
 */
@Injectable()
export class NotificationEventHandlers implements OnModuleInit {
  constructor(
    private readonly dispatcher: EventDispatcher,
    private readonly replica: GroupReplica,
    private readonly repo: NotificationRepository,
    private readonly notifier: Notifier,
    @Inject(FIRESTORE) private readonly db: Firestore,
  ) {}

  /**
   * Khung chung: đọc thư mục thành viên → dựng danh sách thông báo → ghi hộp thư + processedEvents
   * trong một transaction → push sau commit.
   */
  private async notify(event: CloudEvent, groupId: string, build: (d: MemberDirectoryDoc) => OutgoingNotification[]) {
    let pushes: OutgoingNotification[] = [];
    await processOnce(this.db, event.id, async (tx: Transaction) => {
      const directory = await this.replica.getDirectory(groupId, tx);
      if (!directory) return;
      pushes = this.notifier.writeInbox(tx, build(directory));
    });
    await this.notifier.push(pushes);
  }

  onModuleInit() {
    // group.* → replica; thông báo khi có người tham gia / nhận hồ sơ khách
    this.dispatcher.on(GROUP_EVENTS as 'gombill.group.created.v1'[], async (event) => {
      const data = event.data;
      let pushes: OutgoingNotification[] = [];
      await processOnce(this.db, event.id, async (tx) => {
        const write = await this.replica.prepare(tx, data);
        if (!write) return;
        write();
        const type = event.type as EventType;
        const directory = { name: data.name, members: data.members } as MemberDirectoryDoc;
        if (type === 'gombill.group.member_joined.v1') {
          const joined = data as unknown as CloudEvent<'gombill.group.member_joined.v1'>['data'];
          const others = Object.entries(data.members).filter(([id, m]) => id !== joined.memberId && m.status === 'ACTIVE' && m.userId);
          pushes = this.notifier.writeInbox(
            tx,
            others.map(([, m]) => ({
              uid: m.userId!,
              type: 'MEMBER_ADDED' as const,
              title: `${joined.displayName} đã tham gia nhóm`,
              body: `Nhóm ${data.name}`,
              data: { groupId: data.groupId },
            })),
          );
        } else if (type === 'gombill.group.guest_claimed.v1') {
          const claimed = data as unknown as CloudEvent<'gombill.group.guest_claimed.v1'>['data'];
          pushes = this.notifier.writeInbox(tx, [
            {
              uid: claimed.userId,
              type: 'MEMBER_ADDED',
              title: `Bạn đã nhận hồ sơ “${nameOf(directory, claimed.memberId)}”`,
              body: `Nhóm ${data.name} — toàn bộ lịch sử chi tiêu đã hiển thị`,
              data: { groupId: data.groupId },
            },
          ]);
        }
      });
      await this.notifier.push(pushes);
    });

    this.dispatcher.on('gombill.expense.created.v1', (event) =>
      this.notify(event, event.data.groupId, (d) =>
        event.data.splits
          .filter((s) => s.owedAmount > 0 && s.memberId !== event.data.createdBy)
          .flatMap((s) => {
            const uid = uidOf(d, s.memberId);
            return uid
              ? [
                  {
                    uid,
                    type: 'EXPENSE_CREATED' as const,
                    title: `${nameOf(d, event.data.createdBy)} đã thêm “${event.data.title}”`,
                    body: `Phần của bạn: ${vnd(s.owedAmount)} · Nhóm ${d.name}`,
                    data: { groupId: event.data.groupId, expenseId: event.data.expenseId },
                  },
                ]
              : [];
          }),
      ),
    );

    this.dispatcher.on('gombill.expense.updated.v1', (event) =>
      this.notify(event, event.data.groupId, (d) =>
        [...new Set([event.data.paidBy, ...event.data.splits.map((s) => s.memberId)])]
          .filter((id) => id !== event.data.updatedBy)
          .flatMap((id) => {
            const uid = uidOf(d, id);
            return uid
              ? [
                  {
                    uid,
                    type: 'EXPENSE_UPDATED' as const,
                    title: `“${event.data.title}” vừa được sửa`,
                    body: `${nameOf(d, event.data.updatedBy)} đã cập nhật · Nhóm ${d.name}`,
                    data: { groupId: event.data.groupId, expenseId: event.data.expenseId },
                  },
                ]
              : [];
          }),
      ),
    );

    this.dispatcher.on('gombill.expense.deleted.v1', (event) =>
      this.notify(event, event.data.groupId, (d) =>
        event.data.participantIds
          .filter((id) => id !== event.data.deletedBy)
          .flatMap((id) => {
            const uid = uidOf(d, id);
            return uid
              ? [
                  {
                    uid,
                    type: 'EXPENSE_DELETED' as const,
                    title: `“${event.data.title}” đã bị xóa`,
                    body: `${nameOf(d, event.data.deletedBy)} đã xóa khoản chi · Nhóm ${d.name}`,
                    data: { groupId: event.data.groupId, expenseId: event.data.expenseId },
                  },
                ]
              : [];
          }),
      ),
    );

    this.dispatcher.on('gombill.settlement.requested.v1', (event) => {
      const s = event.data;
      return this.notify(event, s.groupId, (d) => {
        const uid = uidOf(d, s.to);
        return uid
          ? [
              {
                uid,
                type: 'SETTLEMENT_REQUESTED',
                title: settlementRequestedTitle(nameOf(d, s.from), s.amount, s.method),
                body: `Nhóm ${d.name} — bấm để xác nhận`,
                data: { groupId: s.groupId, settlementId: s.settlementId },
              },
            ]
          : [];
      });
    });

    this.dispatcher.on('gombill.settlement.confirmed.v1', (event) => {
      const s = event.data;
      return this.notify(event, s.groupId, (d) => {
        // Xác nhận từ PENDING → báo người nợ; ghi nhận tiền mặt → báo bên còn lại (không phải người ghi)
        const targets = s.recordedBy ? [s.from, s.to].filter((id) => uidOf(d, id) !== s.recordedBy) : [s.from];
        return targets.flatMap((id) => {
          const uid = uidOf(d, id);
          return uid
            ? [
                {
                  uid,
                  type: 'SETTLEMENT_CONFIRMED' as const,
                  title: s.recordedBy
                    ? `Đã ghi nhận ${vnd(s.amount)} tiền mặt giữa ${nameOf(d, s.from)} và ${nameOf(d, s.to)}`
                    : `${nameOf(d, s.to)} đã xác nhận nhận ${vnd(s.amount)}`,
                  body: `Nhóm ${d.name}`,
                  data: { groupId: s.groupId, settlementId: s.settlementId },
                },
              ]
            : [];
        });
      });
    });

    this.dispatcher.on('gombill.settlement.rejected.v1', (event) => {
      const s = event.data;
      return this.notify(event, s.groupId, (d) => {
        const uid = uidOf(d, s.from);
        return uid
          ? [
              {
                uid,
                type: 'SETTLEMENT_REJECTED',
                title: `${nameOf(d, s.to)} báo chưa nhận được ${vnd(s.amount)}`,
                body: s.reason ? `Lý do: ${s.reason}` : `Nhóm ${d.name}`,
                data: { groupId: s.groupId, settlementId: s.settlementId },
              },
            ]
          : [];
      });
    });

    this.dispatcher.on('gombill.settlement.cancelled.v1', (event) => {
      const s = event.data;
      return this.notify(event, s.groupId, (d) => {
        const uid = uidOf(d, s.to);
        return uid
          ? [
              {
                uid,
                type: 'SETTLEMENT_CANCELLED',
                title: `${nameOf(d, s.from)} đã hủy khoản thanh toán ${vnd(s.amount)}`,
                body: `Nhóm ${d.name}`,
                data: { groupId: s.groupId, settlementId: s.settlementId },
              },
            ]
          : [];
      });
    });

    // Projection openDebts cho nhắc nợ tự động (BR-16, BR-17)
    this.dispatcher.on('gombill.ledger.balances_updated.v1', async (event) => {
      const d = event.data;
      await processOnce(this.db, event.id, async (tx) => {
        const current = await this.repo.getOpenDebts(d.groupId, tx);
        if (current && current.version >= d.version) return;
        tx.set(this.repo.openDebtsRef(d.groupId), {
          suggestions: d.suggestions,
          debtSince: d.debtSince,
          pending: d.pending,
          version: d.version,
        } satisfies OpenDebtsDoc);
      });
    });

    // NFR-05: xóa mọi dữ liệu thông báo của người dùng (thiết bị, tùy chọn, hộp thư — BE-05 K4).
    // Các lệnh xóa đều idempotent nên Pub/Sub gửi lại sự kiện cũng an toàn.
    this.dispatcher.on('gombill.user.deleted.v1', async (event) => {
      await this.repo.deleteUserData(event.data.uid);
    });
  }
}
