import { Inject, Injectable } from '@nestjs/common';
import { FIRESTORE, randomCode } from '@gombill/platform';
import type { Firestore, Timestamp, Transaction } from 'firebase-admin/firestore';
import type { GroupDoc, MemberBalancesDoc } from '../domain/group.js';

export interface InviteCodeDoc {
  groupId: string;
  active: boolean;
  createdAt: Timestamp;
}

export interface GuestClaimDoc {
  groupId: string;
  memberId: string;
  createdBy: string;
  status: 'OPEN' | 'USED' | 'REVOKED';
  expiresAt: Timestamp;
  /** expiresAt + 30 ngày — Firestore TTL xóa document sau mốc này (BE-05 K3). Link tạo trước K3 không có trường này. */
  purgeAt?: Timestamp;
  usedBy: string | null;
  usedAt: Timestamp | null;
}

/** userProfiles/{uid} — bản sao tên người dùng từ identity (user.registered / profile_updated). */
export interface UserProfileDoc {
  fullName: string;
  updatedAt: Timestamp;
}

@Injectable()
export class GroupRepository {
  constructor(@Inject(FIRESTORE) readonly db: Firestore) {}

  groupRef(groupId: string) {
    return this.db.collection('groups').doc(groupId);
  }
  inviteRef(code: string) {
    return this.db.collection('inviteCodes').doc(code);
  }
  claimRef(tokenHash: string) {
    return this.db.collection('guestClaims').doc(tokenHash);
  }
  balancesRef(groupId: string) {
    return this.db.collection('memberBalances').doc(groupId);
  }
  profileRef(uid: string) {
    return this.db.collection('userProfiles').doc(uid);
  }

  runTransaction<T>(fn: (tx: Transaction) => Promise<T>): Promise<T> {
    return this.db.runTransaction(fn);
  }

  async getGroup(groupId: string, tx?: Transaction): Promise<GroupDoc | null> {
    const snap = tx ? await tx.get(this.groupRef(groupId)) : await this.groupRef(groupId).get();
    return snap.exists ? (snap.data() as GroupDoc) : null;
  }

  async getInvite(code: string, tx: Transaction): Promise<InviteCodeDoc | null> {
    const snap = await tx.get(this.inviteRef(code));
    return snap.exists ? (snap.data() as InviteCodeDoc) : null;
  }

  async getClaim(tokenHash: string, tx: Transaction): Promise<GuestClaimDoc | null> {
    const snap = await tx.get(this.claimRef(tokenHash));
    return snap.exists ? (snap.data() as GuestClaimDoc) : null;
  }

  async getBalances(groupId: string, tx: Transaction): Promise<MemberBalancesDoc | null> {
    const snap = await tx.get(this.balancesRef(groupId));
    return snap.exists ? (snap.data() as MemberBalancesDoc) : null;
  }

  async getProfile(uid: string, tx: Transaction): Promise<UserProfileDoc | null> {
    const snap = await tx.get(this.profileRef(uid));
    return snap.exists ? (snap.data() as UserProfileDoc) : null;
  }

  /** Chọn mã mời chưa dùng: đọc trước vài ứng viên (mọi lệnh đọc phải đứng trước lệnh ghi). */
  async pickFreeInviteCode(tx: Transaction): Promise<string> {
    const candidates = Array.from({ length: 4 }, () => randomCode(6));
    const snaps = await Promise.all(candidates.map((c) => tx.get(this.inviteRef(c))));
    const idx = snaps.findIndex((s) => !s.exists);
    if (idx === -1) throw new Error('Không sinh được mã mời — thử lại');
    return candidates[idx]!;
  }

  async groupsOfUser(uid: string): Promise<{ id: string; data: GroupDoc }[]> {
    const snap = await this.db.collection('groups').where('memberUids', 'array-contains', uid).get();
    return snap.docs.map((d) => ({ id: d.id, data: d.data() as GroupDoc }));
  }
}
