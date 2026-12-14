import { Inject, Injectable } from '@nestjs/common';
import type { EventPayload, MemberSnapshot } from '@gombill/contracts';
import { Timestamp, type Firestore, type Transaction } from 'firebase-admin/firestore';
import { AppError } from './errors.js';
import { FIRESTORE } from './tokens.js';

/** `groupAccess/{groupId}` — security rules của database dựa vào đây (BE-03 mục 1). */
export interface GroupAccessDoc {
  memberUids: string[];
  archived: boolean;
  version: number;
  updatedAt: Timestamp;
}

/** `memberDirectory/{groupId}` — bản sao memberId → userId/tên/vai trò/trạng thái (ADR-06). */
export interface MemberDirectoryDoc {
  name: string;
  members: Record<string, MemberSnapshot>;
  version: number;
  updatedAt: Timestamp;
}

export type GroupSnapshotPayload = Pick<
  EventPayload<'gombill.group.created.v1'>,
  'groupId' | 'name' | 'archived' | 'version' | 'memberUids' | 'members'
>;

export interface MembershipView {
  groupId: string;
  memberId: string;
  member: MemberSnapshot;
  directory: MemberDirectoryDoc;
  archived: boolean;
  isAdmin: boolean;
}

/** Thứ tự thành viên trong nhóm (trường `order`) — dùng làm ưu tiên làm tròn BR-05. */
export function memberOrder(directory: Pick<MemberDirectoryDoc, 'members'>): string[] {
  return Object.entries(directory.members)
    .sort(([, a], [, b]) => a.order - b.order)
    .map(([id]) => id);
}

export function memberIdOfUser(directory: Pick<MemberDirectoryDoc, 'members'>, uid: string): string | undefined {
  return Object.entries(directory.members).find(([, m]) => m.userId === uid && m.status === 'ACTIVE')?.[0];
}

/**
 * Bản sao thành viên nhóm mà expense/ledger/notification tự duy trì từ sự kiện group.*.
 * Sự kiện luôn mang ảnh chụp đầy đủ nên consumer GHI ĐÈ; bỏ qua sự kiện có version cũ hơn.
 */
@Injectable()
export class GroupReplica {
  constructor(@Inject(FIRESTORE) private readonly db: Firestore) {}

  accessRef(groupId: string) {
    return this.db.collection('groupAccess').doc(groupId);
  }

  directoryRef(groupId: string) {
    return this.db.collection('memberDirectory').doc(groupId);
  }

  /**
   * Bước đọc (trong transaction). Trả về hàm ghi nếu cần áp dụng, null nếu sự kiện đã cũ.
   * Tách đọc/ghi để consumer có thể đọc thêm document khác trước khi ghi (ràng buộc Firestore).
   */
  async prepare(tx: Transaction, snap: GroupSnapshotPayload): Promise<(() => void) | null> {
    const current = await tx.get(this.accessRef(snap.groupId));
    if (current.exists && (current.data() as GroupAccessDoc).version >= snap.version) return null;
    return () => {
      const updatedAt = Timestamp.now();
      tx.set(this.accessRef(snap.groupId), {
        memberUids: snap.memberUids,
        archived: snap.archived,
        version: snap.version,
        updatedAt,
      } satisfies GroupAccessDoc);
      tx.set(this.directoryRef(snap.groupId), {
        name: snap.name,
        members: snap.members,
        version: snap.version,
        updatedAt,
      } satisfies MemberDirectoryDoc);
    };
  }

  async getDirectory(groupId: string, tx?: Transaction): Promise<MemberDirectoryDoc | null> {
    const ref = this.directoryRef(groupId);
    const snap = tx ? await tx.get(ref) : await ref.get();
    return snap.exists ? (snap.data() as MemberDirectoryDoc) : null;
  }

  /** Người gọi phải là thành viên ACTIVE của nhóm; trả về memberId của họ. */
  async requireMember(groupId: string, uid: string, tx?: Transaction): Promise<MembershipView> {
    const directory = await this.getDirectory(groupId, tx);
    const memberId = directory ? memberIdOfUser(directory, uid) : undefined;
    if (!directory || !memberId) throw new AppError('NOT_GROUP_MEMBER');
    const member = directory.members[memberId]!;
    const accessSnap = tx ? await tx.get(this.accessRef(groupId)) : await this.accessRef(groupId).get();
    const archived = accessSnap.exists ? (accessSnap.data() as GroupAccessDoc).archived : false;
    return { groupId, memberId, member, directory, archived, isAdmin: member.role === 'ADMIN' };
  }
}
