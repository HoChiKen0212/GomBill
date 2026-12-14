import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { EventDispatcher, FIRESTORE, Outbox, processOnce } from '@gombill/platform';
import { Timestamp, type Firestore } from 'firebase-admin/firestore';
import { computeMemberUids, groupSnapshot, isDisplayNameTaken, type GroupDoc } from '../domain/group.js';
import type { UserProfileDoc } from '../infrastructure/group.repository.js';

/**
 * group-service nhận:
 *  - user.registered / user.profile_updated → bản sao tên; đổi tên hiển thị ở các nhóm nếu người dùng chưa tự đặt tên khác
 *  - ledger.member_balance_changed → projection memberBalances (chặn rời nhóm — BR-14)
 */
@Injectable()
export class GroupEventHandlers implements OnModuleInit {
  constructor(
    private readonly dispatcher: EventDispatcher,
    private readonly outbox: Outbox,
    @Inject(FIRESTORE) private readonly db: Firestore,
  ) {}

  onModuleInit() {
    this.dispatcher.on(['gombill.user.registered.v1', 'gombill.user.profile_updated.v1'], async (event) => {
      const { uid, fullName } = event.data;
      await processOnce(this.db, event.id, async (tx) => {
        const profileRef = this.db.collection('userProfiles').doc(uid);
        const old = (await tx.get(profileRef)).data() as UserProfileDoc | undefined;
        const groups = await tx.get(this.db.collection('groups').where('memberUids', 'array-contains', uid));

        tx.set(profileRef, { fullName, updatedAt: Timestamp.now() } satisfies UserProfileDoc);
        if (!old || old.fullName === fullName) return;

        for (const doc of groups.docs) {
          const g = doc.data() as GroupDoc;
          const entry = Object.entries(g.members).find(([, m]) => m.userId === uid && m.status === 'ACTIVE');
          if (!entry) continue;
          const [memberId, member] = entry;
          // Chỉ đổi khi tên trong nhóm vẫn là tên cũ của hồ sơ và tên mới không trùng (BR-14b)
          if (member.displayName !== old.fullName || isDisplayNameTaken(g, fullName, memberId)) continue;
          const next: GroupDoc = {
            ...g,
            members: { ...g.members, [memberId]: { ...member, displayName: fullName } },
            version: g.version + 1,
            updatedAt: Timestamp.now(),
          };
          next.memberUids = computeMemberUids(next.members);
          tx.set(doc.ref, next);
          this.outbox.add(tx, 'gombill.group.member_updated.v1', { ...groupSnapshot(doc.id, next), memberId }, { groupId: doc.id });
        }
      });
    });

    this.dispatcher.on('gombill.user.deleted.v1', async (event) => {
      await processOnce(this.db, event.id, async (tx) => {
        tx.set(this.db.collection('userProfiles').doc(event.data.uid), { deleted: true, updatedAt: Timestamp.now() }, { merge: true });
      });
    });

    this.dispatcher.on('gombill.ledger.member_balance_changed.v1', async (event) => {
      const { groupId, memberId, net, hasPending } = event.data;
      await processOnce(this.db, event.id, async (tx) => {
        tx.set(this.db.collection('memberBalances').doc(groupId), { byMember: { [memberId]: { net, hasPending } } }, { merge: true });
      });
    });
  }
}
