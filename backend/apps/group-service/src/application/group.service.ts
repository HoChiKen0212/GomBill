import { Inject, Injectable } from '@nestjs/common';
import type {
  AddGuestRequest,
  ClaimLinkResponse,
  CreateGroupRequest,
  Group,
  InviteCodeResponse,
  UpdateMemberRequest,
} from '@gombill/contracts';
import {
  AppError,
  assertVersion,
  DAY_MS,
  IdempotencyStore,
  iso,
  Outbox,
  randomToken,
  SERVICE_CONFIG,
  sha256,
  ulid,
  type AuthUser,
  type ServiceConfig,
} from '@gombill/platform';
import { Timestamp, type Transaction } from 'firebase-admin/firestore';
import {
  assertNoBalance,
  assertNotArchived,
  computeMemberUids,
  countActiveAdmins,
  groupSnapshot,
  inviteDeepLink,
  isDisplayNameTaken,
  memberIdOfUid,
  nextOrder,
  requireAdmin,
  requireMembership,
  toGroupDto,
  uniqueDisplayName,
  type GroupDoc,
  type MemberDoc,
} from '../domain/group.js';
import { GroupRepository, type GuestClaimDoc } from '../infrastructure/group.repository.js';

const CLAIM_TTL_MS = 7 * DAY_MS; // BR-14c
/** Giữ link nhận hồ sơ thêm 30 ngày sau khi hết hạn để tra vết, rồi Firestore TTL xóa theo `purgeAt` (BE-05 K3). */
const CLAIM_PURGE_AFTER_MS = 30 * DAY_MS;

@Injectable()
export class GroupService {
  constructor(
    private readonly repo: GroupRepository,
    private readonly outbox: Outbox,
    private readonly idempotency: IdempotencyStore,
    @Inject(SERVICE_CONFIG) private readonly config: ServiceConfig,
  ) {}

  private dto(groupId: string, g: GroupDoc, uid: string): Group {
    return toGroupDto(groupId, g, uid, this.config.publicAppUrl);
  }

  private async displayNameFor(user: AuthUser, tx: Transaction): Promise<string> {
    const profile = await this.repo.getProfile(user.uid, tx);
    return profile?.fullName ?? user.name ?? user.email?.split('@')[0] ?? 'Thành viên';
  }

  private async loadForUpdate(tx: Transaction, groupId: string): Promise<GroupDoc> {
    const g = await this.repo.getGroup(groupId, tx);
    if (!g) throw new AppError('NOT_GROUP_MEMBER');
    return g;
  }

  /** Lưu nhóm với version mới; memberUids luôn được tính lại từ members. */
  private save(tx: Transaction, groupId: string, g: GroupDoc): GroupDoc {
    const next: GroupDoc = { ...g, memberUids: computeMemberUids(g.members), version: g.version + 1, updatedAt: Timestamp.now() };
    tx.set(this.repo.groupRef(groupId), next);
    return next;
  }

  async create(user: AuthUser, body: CreateGroupRequest, key: string | undefined) {
    return this.idempotency.run({ uid: user.uid, operation: 'createGroup', key }, body, async (tx) => {
      const displayName = await this.displayNameFor(user, tx);
      const inviteCode = await this.repo.pickFreeInviteCode(tx);
      const now = Timestamp.now();
      const groupId = ulid();
      const memberId = `mem_${ulid()}`;
      const g: GroupDoc = {
        name: body.name,
        status: 'ACTIVE',
        createdBy: user.uid,
        memberUids: [user.uid],
        members: { [memberId]: { displayName, userId: user.uid, role: 'ADMIN', status: 'ACTIVE', joinedAt: now, order: 0 } },
        inviteCode,
        version: 1,
        createdAt: now,
        updatedAt: now,
      };
      tx.create(this.repo.groupRef(groupId), g);
      tx.create(this.repo.inviteRef(inviteCode), { groupId, active: true, createdAt: now });
      this.outbox.add(tx, 'gombill.group.created.v1', groupSnapshot(groupId, g), { groupId, subject: `groups/${groupId}` });
      return { status: 201, body: this.dto(groupId, g, user.uid) };
    });
  }

  async get(user: AuthUser, groupId: string): Promise<Group> {
    const g = await this.repo.getGroup(groupId);
    requireMembership(g, user.uid);
    return this.dto(groupId, g!, user.uid);
  }

  async rename(user: AuthUser, groupId: string, name: string, expectedVersion: number): Promise<Group> {
    return this.repo.runTransaction(async (tx) => {
      const g = await this.loadForUpdate(tx, groupId);
      requireAdmin(g, user.uid);
      assertNotArchived(g);
      assertVersion(g.version, expectedVersion);
      const next = this.save(tx, groupId, { ...g, name });
      this.outbox.add(tx, 'gombill.group.updated.v1', groupSnapshot(groupId, next), { groupId });
      return this.dto(groupId, next, user.uid);
    });
  }

  async archive(user: AuthUser, groupId: string): Promise<Group> {
    return this.repo.runTransaction(async (tx) => {
      const g = await this.loadForUpdate(tx, groupId);
      requireAdmin(g, user.uid);
      if (g.status === 'ARCHIVED') return this.dto(groupId, g, user.uid);
      const next = this.save(tx, groupId, { ...g, status: 'ARCHIVED' });
      tx.set(this.repo.inviteRef(g.inviteCode), { active: false }, { merge: true });
      this.outbox.add(tx, 'gombill.group.archived.v1', groupSnapshot(groupId, next), { groupId });
      return this.dto(groupId, next, user.uid);
    });
  }

  async rotateInviteCode(user: AuthUser, groupId: string): Promise<InviteCodeResponse> {
    return this.repo.runTransaction(async (tx) => {
      const g = await this.loadForUpdate(tx, groupId);
      requireAdmin(g, user.uid);
      assertNotArchived(g);
      const inviteCode = await this.repo.pickFreeInviteCode(tx);
      tx.set(this.repo.inviteRef(g.inviteCode), { active: false }, { merge: true });
      tx.create(this.repo.inviteRef(inviteCode), { groupId, active: true, createdAt: Timestamp.now() });
      this.save(tx, groupId, { ...g, inviteCode });
      return { inviteCode, inviteDeepLink: inviteDeepLink(this.config.publicAppUrl, inviteCode) };
    });
  }

  /** POST /v1/groups:join — đã là thành viên thì trả về nhóm (idempotent). */
  async join(user: AuthUser, inviteCode: string): Promise<Group> {
    return this.repo.runTransaction(async (tx) => {
      const invite = await this.repo.getInvite(inviteCode, tx);
      if (!invite?.active) throw new AppError('NOT_FOUND', 'Mã mời không đúng hoặc đã đổi');
      const g = await this.loadForUpdate(tx, invite.groupId);
      const baseName = await this.displayNameFor(user, tx);
      const groupId = invite.groupId;
      if (memberIdOfUid(g, user.uid)) return this.dto(groupId, g, user.uid);
      assertNotArchived(g);

      // Người từng rời nhóm tham gia lại → dùng lại memberId cũ để lịch sử liền mạch.
      const previous = Object.entries(g.members).find(([, m]) => m.userId === user.uid && m.status === 'REMOVED');
      const memberId = previous?.[0] ?? `mem_${ulid()}`;
      const displayName = uniqueDisplayName(g, previous?.[1].displayName ?? baseName);
      const member: MemberDoc = {
        displayName,
        userId: user.uid,
        role: 'MEMBER',
        status: 'ACTIVE',
        joinedAt: Timestamp.now(),
        order: previous?.[1].order ?? nextOrder(g),
      };
      const next = this.save(tx, groupId, { ...g, members: { ...g.members, [memberId]: member } });
      this.outbox.add(
        tx,
        'gombill.group.member_joined.v1',
        { ...groupSnapshot(groupId, next), memberId, userId: user.uid, displayName },
        { groupId },
      );
      return this.dto(groupId, next, user.uid);
    });
  }

  async addGuest(user: AuthUser, groupId: string, body: AddGuestRequest, key: string | undefined) {
    return this.idempotency.run({ uid: user.uid, operation: `addGuest:${groupId}`, key }, body, async (tx) => {
      const g = await this.loadForUpdate(tx, groupId);
      requireMembership(g, user.uid); // Q1: mọi thành viên được thêm khách
      assertNotArchived(g);
      if (isDisplayNameTaken(g, body.displayName)) throw new AppError('DISPLAY_NAME_TAKEN');
      const memberId = `mem_${ulid()}`;
      const member: MemberDoc = {
        displayName: body.displayName,
        userId: null,
        role: 'MEMBER',
        status: 'GUEST',
        joinedAt: Timestamp.now(),
        order: nextOrder(g),
      };
      const next = this.save(tx, groupId, { ...g, members: { ...g.members, [memberId]: member } });
      this.outbox.add(
        tx,
        'gombill.group.guest_added.v1',
        { ...groupSnapshot(groupId, next), memberId, displayName: body.displayName },
        { groupId },
      );
      return { status: 201, body: this.dto(groupId, next, user.uid) };
    });
  }

  async updateMember(
    user: AuthUser,
    groupId: string,
    memberId: string,
    body: UpdateMemberRequest,
    expectedVersion: number,
  ): Promise<Group> {
    return this.repo.runTransaction(async (tx) => {
      const g = await this.loadForUpdate(tx, groupId);
      requireAdmin(g, user.uid);
      assertNotArchived(g);
      assertVersion(g.version, expectedVersion);
      const target = g.members[memberId];
      if (!target || target.status === 'REMOVED') throw new AppError('NOT_FOUND', 'Không tìm thấy thành viên');

      const updated: MemberDoc = { ...target };
      if (body.displayName !== undefined) {
        if (isDisplayNameTaken(g, body.displayName, memberId)) throw new AppError('DISPLAY_NAME_TAKEN');
        updated.displayName = body.displayName;
      }
      if (body.role !== undefined && body.role !== target.role) {
        if (body.role === 'ADMIN' && target.status !== 'ACTIVE') {
          throw new AppError('VALIDATION_FAILED', 'Khách không thể làm Admin', { errors: [{ field: 'role', message: 'guest' }] });
        }
        updated.role = body.role;
      }
      const members = { ...g.members, [memberId]: updated };
      if (countActiveAdmins(members) === 0) throw new AppError('INVALID_STATE', 'Nhóm cần ít nhất 1 Admin');
      const next = this.save(tx, groupId, { ...g, members });
      this.outbox.add(tx, 'gombill.group.member_updated.v1', { ...groupSnapshot(groupId, next), memberId }, { groupId });
      return this.dto(groupId, next, user.uid);
    });
  }

  /** DELETE thành viên (Admin) hoặc rời nhóm (chính mình) — BR-14. */
  async removeMember(user: AuthUser, groupId: string, memberId: string | 'self'): Promise<void> {
    await this.repo.runTransaction(async (tx) => {
      const g = await this.loadForUpdate(tx, groupId);
      const balances = await this.repo.getBalances(groupId, tx);
      const me = requireMembership(g, user.uid);
      const targetId = memberId === 'self' ? me.memberId : memberId;
      if (targetId !== me.memberId && !me.isAdmin) throw new AppError('ADMIN_REQUIRED');
      const target = g.members[targetId];
      if (!target || target.status === 'REMOVED') throw new AppError('NOT_FOUND', 'Không tìm thấy thành viên');

      assertNoBalance(balances, targetId);
      const members = { ...g.members, [targetId]: { ...target, status: 'REMOVED' as const, role: 'MEMBER' as const } };
      const remainingUsers = Object.values(members).filter((m) => m.status === 'ACTIVE' && m.userId).length;
      if (remainingUsers > 0 && countActiveAdmins(members) === 0) {
        throw new AppError('INVALID_STATE', 'Hãy cấp quyền Admin cho người khác trước khi rời nhóm');
      }
      const next = this.save(tx, groupId, { ...g, members });
      this.outbox.add(
        tx,
        'gombill.group.member_removed.v1',
        { ...groupSnapshot(groupId, next), memberId: targetId, userId: target.userId },
        { groupId },
      );
    });
  }

  async createClaimLink(user: AuthUser, groupId: string, memberId: string): Promise<ClaimLinkResponse> {
    return this.repo.runTransaction(async (tx) => {
      const g = await this.loadForUpdate(tx, groupId);
      requireAdmin(g, user.uid);
      assertNotArchived(g);
      if (g.members[memberId]?.status !== 'GUEST') throw new AppError('INVALID_STATE', 'Chỉ tạo link cho thành viên khách');
      const token = randomToken(32);
      const expiresAt = Timestamp.fromMillis(Date.now() + CLAIM_TTL_MS);
      tx.create(this.repo.claimRef(sha256(token)), {
        groupId,
        memberId,
        createdBy: user.uid,
        status: 'OPEN',
        expiresAt,
        purgeAt: Timestamp.fromMillis(expiresAt.toMillis() + CLAIM_PURGE_AFTER_MS),
        usedBy: null,
        usedAt: null,
      } satisfies GuestClaimDoc);
      return {
        claimLink: `${this.config.publicAppUrl.replace(/\/$/, '')}/claim/${token}`,
        token,
        expiresAt: iso(expiresAt),
      };
    });
  }

  /** POST /v1/guest-claims:accept — BR-14c. Không phải sửa khoản chi/số dư vì mọi thứ dùng memberId. */
  async acceptClaim(user: AuthUser, token: string): Promise<Group> {
    return this.repo.runTransaction(async (tx) => {
      const tokenHash = sha256(token);
      const claim = await this.repo.getClaim(tokenHash, tx);
      if (!claim || claim.status !== 'OPEN' || claim.expiresAt.toMillis() < Date.now()) {
        throw new AppError('CLAIM_LINK_INVALID');
      }
      const g = await this.loadForUpdate(tx, claim.groupId);
      if (memberIdOfUid(g, user.uid)) throw new AppError('ALREADY_MEMBER');
      const guest = g.members[claim.memberId];
      if (guest?.status !== 'GUEST') throw new AppError('CLAIM_LINK_INVALID');
      assertNotArchived(g);

      const members = { ...g.members, [claim.memberId]: { ...guest, userId: user.uid, status: 'ACTIVE' as const } };
      const next = this.save(tx, claim.groupId, { ...g, members });
      tx.update(this.repo.claimRef(tokenHash), { status: 'USED', usedBy: user.uid, usedAt: Timestamp.now() });
      this.outbox.add(
        tx,
        'gombill.group.guest_claimed.v1',
        { ...groupSnapshot(claim.groupId, next), memberId: claim.memberId, userId: user.uid },
        { groupId: claim.groupId },
      );
      return this.dto(claim.groupId, next, user.uid);
    });
  }
}
