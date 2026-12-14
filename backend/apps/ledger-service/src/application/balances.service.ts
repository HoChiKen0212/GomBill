import { Injectable } from '@nestjs/common';
import type { BalancesResponse, MeSummary } from '@gombill/contracts';
import { GroupReplica, memberIdOfUser, type AuthUser } from '@gombill/platform';
import { toBalancesDto } from '../domain/ledger.js';
import { LedgerRepository } from '../infrastructure/ledger.repository.js';

@Injectable()
export class BalancesService {
  constructor(
    private readonly repo: LedgerRepository,
    private readonly replica: GroupReplica,
  ) {}

  async get(user: AuthUser, groupId: string): Promise<BalancesResponse> {
    await this.replica.requireMember(groupId, user.uid);
    return toBalancesDto(groupId, await this.repo.getBalances(groupId));
  }

  /** GET /v1/me/summary — tổng "đang nợ" / "sắp nhận" trên mọi nhóm (dựa trên gợi ý chuyển tiền). */
  async summary(user: AuthUser): Promise<MeSummary> {
    const rows = await this.repo.balancesOfUser(user.uid);
    const groups: MeSummary['groups'] = [];
    for (const { groupId, data } of rows) {
      const directory = await this.replica.getDirectory(groupId);
      const me = directory ? memberIdOfUser(directory, user.uid) : undefined;
      if (!me) continue;
      const owing = data.suggestions.filter((s) => s.from === me).reduce((a, s) => a + s.amount, 0);
      const receiving = data.suggestions.filter((s) => s.to === me).reduce((a, s) => a + s.amount, 0);
      groups.push({ groupId, myMemberId: me, net: data.net[me] ?? 0, owing, receiving });
    }
    return {
      totalOwing: groups.reduce((a, g) => a + g.owing, 0),
      totalReceiving: groups.reduce((a, g) => a + g.receiving, 0),
      groups,
    };
  }
}
