import { Injectable } from '@nestjs/common';
import { iso, Outbox } from '@gombill/platform';
import type { Transaction } from 'firebase-admin/firestore';
import { memberBalanceChanges, pendingToDto, type BalancesDoc } from '../domain/ledger.js';
import { LedgerRepository } from '../infrastructure/ledger.repository.js';

/** Ghi balances/{groupId} và phát ledger.balances_updated + ledger.member_balance_changed trong cùng transaction. */
@Injectable()
export class BalanceWriter {
  constructor(
    private readonly repo: LedgerRepository,
    private readonly outbox: Outbox,
  ) {}

  commit(tx: Transaction, groupId: string, before: BalancesDoc, after: BalancesDoc): void {
    tx.set(this.repo.balancesRef(groupId), after);
    this.outbox.add(
      tx,
      'gombill.ledger.balances_updated.v1',
      {
        groupId,
        version: after.version,
        net: after.net,
        suggestions: after.suggestions,
        debtSince: Object.fromEntries(Object.entries(after.debtSince).map(([k, v]) => [k, iso(v)])),
        pending: after.pending.map(pendingToDto),
      },
      { groupId },
    );
    for (const change of memberBalanceChanges(before, after)) {
      this.outbox.add(tx, 'gombill.ledger.member_balance_changed.v1', { groupId, ...change }, { groupId });
    }
  }
}
