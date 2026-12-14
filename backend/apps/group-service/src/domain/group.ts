import type { Group, MemberRole, MemberSnapshot, MemberStatus } from '@gombill/contracts';
import { AppError, DAY_MS, iso } from '@gombill/platform';
import type { Timestamp } from 'firebase-admin/firestore';

/** BR-14c: link nhận hồ sơ khách dùng được 7 ngày. */
export const CLAIM_TTL_MS = 7 * DAY_MS;
/** BE-05 K3: giữ document thêm 30 ngày sau khi hết hạn để tra vết, rồi Firestore TTL xóa theo `purgeAt`. */
export const CLAIM_PURGE_AFTER_MS = 30 * DAY_MS;

/** Mốc hết hạn và mốc TTL xóa của một link nhận hồ sơ tạo lúc `nowMs`. */
export function claimLifetime(nowMs: number): { expiresAtMs: number; purgeAtMs: number } {
  const expiresAtMs = nowMs + CLAIM_TTL_MS;
  return { expiresAtMs, purgeAtMs: expiresAtMs + CLAIM_PURGE_AFTER_MS };
}

export interface MemberDoc {
  displayName: string;
  userId: string | null;
  role: MemberRole;
  status: MemberStatus;
  joinedAt: Timestamp;
  order: number;
}

/** group-db/groups/{groupId} — BE-03 mục 2.2 */
export interface GroupDoc {
  name: string;
  status: 'ACTIVE' | 'ARCHIVED';
  createdBy: string;
  memberUids: string[];
  members: Record<string, MemberDoc>;
  inviteCode: string;
  version: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

/** memberBalances/{groupId} — projection từ ledger.member_balance_changed (BR-14) */
export interface MemberBalancesDoc {
  byMember: Record<string, { net: number; hasPending: boolean }>;
}

const norm = (s: string) => s.trim().toLocaleLowerCase('vi');

export function isCurrentMember(m: MemberDoc): boolean {
  return m.status !== 'REMOVED';
}

/** BR-14b — tên hiển thị duy nhất trong nhóm (không phân biệt hoa thường), bỏ qua thành viên đã rời. */
export function isDisplayNameTaken(group: Pick<GroupDoc, 'members'>, name: string, exceptMemberId?: string): boolean {
  return Object.entries(group.members).some(
    ([id, m]) => id !== exceptMemberId && isCurrentMember(m) && norm(m.displayName) === norm(name),
  );
}

/** Tên không trùng cho người tham gia bằng mã mời: "Nguyễn Văn A" → "Nguyễn Văn A (2)". */
export function uniqueDisplayName(group: Pick<GroupDoc, 'members'>, base: string): string {
  const name = base.trim().slice(0, 45) || 'Thành viên';
  if (!isDisplayNameTaken(group, name)) return name;
  for (let i = 2; ; i++) {
    const candidate = `${name} (${i})`;
    if (!isDisplayNameTaken(group, candidate)) return candidate;
  }
}

export function nextOrder(group: Pick<GroupDoc, 'members'>): number {
  return Object.values(group.members).reduce((max, m) => Math.max(max, m.order + 1), 0);
}

/** memberUids = các User đang ACTIVE (phục vụ query & security rules). */
export function computeMemberUids(members: Record<string, MemberDoc>): string[] {
  return [...new Set(Object.values(members).filter((m) => m.status === 'ACTIVE' && m.userId).map((m) => m.userId!))];
}

export function memberIdOfUid(group: Pick<GroupDoc, 'members'>, uid: string): string | undefined {
  return Object.entries(group.members).find(([, m]) => m.userId === uid && m.status === 'ACTIVE')?.[0];
}

export interface Membership {
  memberId: string;
  member: MemberDoc;
  isAdmin: boolean;
}

export function requireMembership(group: GroupDoc | null, uid: string): Membership {
  const memberId = group ? memberIdOfUid(group, uid) : undefined;
  if (!group || !memberId) throw new AppError('NOT_GROUP_MEMBER');
  const member = group.members[memberId]!;
  return { memberId, member, isAdmin: member.role === 'ADMIN' };
}

export function requireAdmin(group: GroupDoc | null, uid: string): Membership {
  const m = requireMembership(group, uid);
  if (!m.isAdmin) throw new AppError('ADMIN_REQUIRED');
  return m;
}

export function assertNotArchived(group: GroupDoc): void {
  if (group.status === 'ARCHIVED') throw new AppError('GROUP_ARCHIVED');
}

/** BR-14 — luôn còn ít nhất 1 Admin là User đang hoạt động. */
export function countActiveAdmins(members: Record<string, MemberDoc>): number {
  return Object.values(members).filter((m) => m.role === 'ADMIN' && m.status === 'ACTIVE' && m.userId).length;
}

/** BR-14 — chỉ xóa/rời khi số dư = 0 và không có tất toán PENDING. */
export function assertNoBalance(balances: MemberBalancesDoc | null, memberId: string): void {
  const b = balances?.byMember[memberId];
  if (b && (b.net !== 0 || b.hasPending)) {
    throw new AppError('MEMBER_HAS_BALANCE', b.hasPending ? 'Còn khoản thanh toán đang chờ xác nhận' : 'Số dư chưa về 0');
  }
}

export function toMemberSnapshots(members: Record<string, MemberDoc>): Record<string, MemberSnapshot> {
  return Object.fromEntries(
    Object.entries(members).map(([id, m]) => [
      id,
      { userId: m.userId, displayName: m.displayName, role: m.role, status: m.status, order: m.order },
    ]),
  );
}

/** Phần ảnh chụp chung mà mọi sự kiện group.* mang theo. */
export function groupSnapshot(groupId: string, g: GroupDoc) {
  return {
    groupId,
    name: g.name,
    archived: g.status === 'ARCHIVED',
    version: g.version,
    memberUids: g.memberUids,
    members: toMemberSnapshots(g.members),
  };
}

export function inviteDeepLink(publicAppUrl: string, code: string): string {
  return `${publicAppUrl.replace(/\/$/, '')}/join/${code}`;
}

export function toGroupDto(groupId: string, g: GroupDoc, viewerUid: string, publicAppUrl: string): Group {
  const isAdmin = (() => {
    const id = memberIdOfUid(g, viewerUid);
    return id !== undefined && g.members[id]!.role === 'ADMIN';
  })();
  return {
    groupId,
    name: g.name,
    status: g.status,
    createdBy: g.createdBy,
    memberUids: g.memberUids,
    members: Object.fromEntries(
      Object.entries(g.members).map(([id, m]) => [
        id,
        { displayName: m.displayName, userId: m.userId, role: m.role, status: m.status, joinedAt: iso(m.joinedAt), order: m.order },
      ]),
    ),
    ...(isAdmin ? { inviteCode: g.inviteCode, inviteDeepLink: inviteDeepLink(publicAppUrl, g.inviteCode) } : {}),
    version: g.version,
    createdAt: iso(g.createdAt),
    updatedAt: iso(g.updatedAt),
  };
}
