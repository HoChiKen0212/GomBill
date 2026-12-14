import { Injectable, Logger } from '@nestjs/common';
import { balancesEqual } from '@gombill/domain-core';
import { Timestamp } from 'firebase-admin/firestore';
import { rebuildFromSources, recompute } from '../domain/ledger.js';
import { LedgerRepository } from '../infrastructure/ledger.repository.js';
import { BalanceWriter } from './balance-writer.js';

/**
 * Job đối soát hằng đêm (BE-01 mục 9): tính lại số dư từ expenseSnapshots + settlements, so sánh, cảnh báo.
 * `fix=true` thì ghi đè bằng kết quả tính lại (dùng khi đã điều tra xong).
 */
@Injectable()
export class ReconcileService {
  private readonly logger = new Logger(ReconcileService.name);

  constructor(
    private readonly repo: LedgerRepository,
    private readonly writer: BalanceWriter,
  ) {}

  async run(fix: boolean) {
    const all = await this.repo.allBalances();
    const mismatched: { groupId: string; fixed: boolean }[] = [];
    for (const { groupId, data } of all) {
      const [expenses, settlements] = await Promise.all([this.repo.snapshotsOfGroup(groupId), this.repo.settlementsOfGroup(groupId)]);
      const rebuilt = rebuildFromSources(expenses, settlements);
      if (balancesEqual(rebuilt.net, data.net) && balancesEqual(rebuilt.provisional, data.provisional)) continue;

      this.logger.error(`LEDGER_MISMATCH group=${groupId} stored=${JSON.stringify(data.net)} rebuilt=${JSON.stringify(rebuilt.net)}`);
      if (fix) {
        await this.repo.runTransaction(async (tx) => {
          const before = await this.repo.getBalances(groupId, tx);
          const after = recompute({ ...before, net: rebuilt.net, provisional: rebuilt.provisional }, Timestamp.now());
          this.writer.commit(tx, groupId, before, after);
        });
      }
      mismatched.push({ groupId, fixed: fix });
    }
    return { checked: all.length, mismatched };
  }
}
