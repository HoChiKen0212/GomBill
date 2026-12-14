import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import type { EventType } from '@gombill/contracts';
import { EventDispatcher, FIRESTORE, GroupReplica, processOnce } from '@gombill/platform';
import type { Firestore } from 'firebase-admin/firestore';

export const GROUP_EVENTS: EventType[] = [
  'gombill.group.created.v1',
  'gombill.group.updated.v1',
  'gombill.group.archived.v1',
  'gombill.group.member_joined.v1',
  'gombill.group.guest_added.v1',
  'gombill.group.guest_claimed.v1',
  'gombill.group.member_updated.v1',
  'gombill.group.member_removed.v1',
];

/** group.* → cập nhật groupAccess (security rules) + memberDirectory (kiểm tra thành viên khi tạo khoản chi). */
@Injectable()
export class GroupReplicaHandlers implements OnModuleInit {
  constructor(
    private readonly dispatcher: EventDispatcher,
    private readonly replica: GroupReplica,
    @Inject(FIRESTORE) private readonly db: Firestore,
  ) {}

  onModuleInit() {
    this.dispatcher.on(GROUP_EVENTS as 'gombill.group.created.v1'[], async (event) => {
      await processOnce(this.db, event.id, async (tx) => {
        const write = await this.replica.prepare(tx, event.data);
        write?.();
      });
    });
  }
}
