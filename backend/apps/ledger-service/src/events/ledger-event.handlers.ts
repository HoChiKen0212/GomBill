import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import type { CloudEvent, EventType } from '@gombill/contracts';
import { EventDispatcher, FIRESTORE, GroupReplica, processOnce } from '@gombill/platform';
import { Timestamp, type Firestore } from 'firebase-admin/firestore';
import { BalanceWriter } from '../application/balance-writer.js';
import { applyExpenseChange, emptyBalances, recompute, snapshotToExpense, type ExpenseSnapshotDoc } from '../domain/ledger.js';
import { LedgerRepository } from '../infrastructure/ledger.repository.js';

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

type ExpenseEvent = CloudEvent<'gombill.expense.created.v1' | 'gombill.expense.updated.v1' | 'gombill.expense.deleted.v1'>;

/**
 * ledger-service nhận:
 *  - group.*   → replica thành viên + balances.memberUids (security rules của ledger-db)
 *  - expense.* → cập nhật số dư tăng dần, idempotent (BE-03 mục 4.2)
 *  - user.payment_account_updated / user.deleted → paymentProfiles (sinh VietQR)
 */
@Injectable()
export class LedgerEventHandlers implements OnModuleInit {
  constructor(
    private readonly dispatcher: EventDispatcher,
    private readonly replica: GroupReplica,
    private readonly repo: LedgerRepository,
    private readonly writer: BalanceWriter,
    @Inject(FIRESTORE) private readonly db: Firestore,
  ) {}

  onModuleInit() {
    this.dispatcher.on(GROUP_EVENTS as 'gombill.group.created.v1'[], async (event) => {
      const { groupId, memberUids } = event.data;
      await processOnce(this.db, event.id, async (tx) => {
        const write = await this.replica.prepare(tx, event.data);
        const balancesSnap = await tx.get(this.repo.balancesRef(groupId));
        if (!write) return;
        write();
        if (balancesSnap.exists) tx.update(this.repo.balancesRef(groupId), { memberUids });
        else tx.set(this.repo.balancesRef(groupId), emptyBalances(memberUids));
      });
    });

    this.dispatcher.on(
      ['gombill.expense.created.v1', 'gombill.expense.updated.v1', 'gombill.expense.deleted.v1'],
      (event) => this.onExpense(event as ExpenseEvent),
    );

    this.dispatcher.on('gombill.user.payment_account_updated.v1', async (event) => {
      const d = event.data;
      await processOnce(this.db, event.id, async (tx) => {
        const ref = this.repo.profileRef(d.uid);
        if (d.bankBin && d.accountNumber && d.accountName && d.bankShortName) {
          tx.set(ref, { bankBin: d.bankBin, bankShortName: d.bankShortName, accountNumber: d.accountNumber, accountName: d.accountName });
        } else {
          tx.delete(ref);
        }
      });
    });

    this.dispatcher.on('gombill.user.deleted.v1', async (event) => {
      await processOnce(this.db, event.id, async (tx) => {
        tx.delete(this.repo.profileRef(event.data.uid));
      });
    });
  }

  /**
   * 1. processedEvents → bỏ qua nếu đã xử lý · 2. snapshot cũ → bỏ qua nếu version ≤ · 3. đọc balances
   * 4. delta = mới − cũ · 5–7. áp delta, kiểm tra Σ=0, tính gợi ý · 8. ghi balances + snapshot + outbox.
   */
  private async onExpense(event: ExpenseEvent) {
    const d = event.data;
    await processOnce(this.db, event.id, async (tx) => {
      const old = await this.repo.getSnapshot(d.groupId, d.expenseId, tx);
      if (old && d.version <= old.version) return;
      const before = await this.repo.getBalances(d.groupId, tx);

      const next: ExpenseSnapshotDoc =
        event.type === 'gombill.expense.deleted.v1'
          ? { ...(old ?? { paidBy: '', totalAmount: 0, splits: [] }), groupId: d.groupId, expenseId: d.expenseId, version: d.version, deleted: true }
          : {
              groupId: d.groupId,
              expenseId: d.expenseId,
              version: d.version,
              deleted: false,
              paidBy: (d as CloudEvent<'gombill.expense.created.v1'>['data']).paidBy,
              totalAmount: (d as CloudEvent<'gombill.expense.created.v1'>['data']).totalAmount,
              splits: (d as CloudEvent<'gombill.expense.created.v1'>['data']).splits,
            };

      const now = Timestamp.now();
      const after = recompute(
        { ...applyExpenseChange(before, snapshotToExpense(old), snapshotToExpense(next)), lastExpenseVersionAt: Timestamp.fromDate(new Date(event.time)) },
        now,
      );
      tx.set(this.repo.snapshotRef(d.groupId, d.expenseId), next);
      this.writer.commit(tx, d.groupId, before, after);
    });
  }
}
