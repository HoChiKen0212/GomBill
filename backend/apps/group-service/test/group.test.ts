import { Timestamp } from 'firebase-admin/firestore';
import { describe, expect, it } from 'vitest';
import {
  assertNoBalance,
  claimLifetime,
  CLAIM_PURGE_AFTER_MS,
  CLAIM_TTL_MS,
  computeMemberUids,
  countActiveAdmins,
  isDisplayNameTaken,
  requireAdmin,
  toGroupDto,
  uniqueDisplayName,
  type GroupDoc,
} from '../src/domain/group.js';

const ts = Timestamp.fromMillis(0);
const group: GroupDoc = {
  name: 'Đà Lạt',
  status: 'ACTIVE',
  createdBy: 'uid_1',
  memberUids: ['uid_1', 'uid_2'],
  members: {
    mem_01: { displayName: 'Nguyễn Văn A', userId: 'uid_1', role: 'ADMIN', status: 'ACTIVE', joinedAt: ts, order: 0 },
    mem_02: { displayName: 'Trần Thị B', userId: 'uid_2', role: 'MEMBER', status: 'ACTIVE', joinedAt: ts, order: 1 },
    mem_03: { displayName: 'Lê Văn C', userId: null, role: 'MEMBER', status: 'GUEST', joinedAt: ts, order: 2 },
    mem_04: { displayName: 'Cũ', userId: 'uid_4', role: 'MEMBER', status: 'REMOVED', joinedAt: ts, order: 3 },
  },
  inviteCode: 'DL7K2Q',
  version: 3,
  createdAt: ts,
  updatedAt: ts,
};

describe('BR-14b — tên hiển thị', () => {
  it('không phân biệt hoa thường, bỏ qua người đã rời', () => {
    expect(isDisplayNameTaken(group, 'lê văn c')).toBe(true);
    expect(isDisplayNameTaken(group, 'cũ')).toBe(false);
    expect(isDisplayNameTaken(group, 'Lê Văn C', 'mem_03')).toBe(false);
  });

  it('tự thêm hậu số khi trùng', () => {
    expect(uniqueDisplayName(group, 'Trần Thị B')).toBe('Trần Thị B (2)');
    expect(uniqueDisplayName(group, 'Phạm D')).toBe('Phạm D');
  });
});

describe('BR-14 — thành viên & Admin', () => {
  it('memberUids chỉ gồm User đang ACTIVE', () => {
    expect(computeMemberUids(group.members)).toEqual(['uid_1', 'uid_2']);
  });

  it('đếm Admin là User', () => {
    expect(countActiveAdmins(group.members)).toBe(1);
  });

  it('chặn xóa khi còn số dư hoặc khoản chờ', () => {
    expect(() => assertNoBalance({ byMember: { mem_02: { net: -1000, hasPending: false } } }, 'mem_02')).toThrow('MEMBER_HAS_BALANCE');
    expect(() => assertNoBalance({ byMember: { mem_02: { net: 0, hasPending: true } } }, 'mem_02')).toThrow('MEMBER_HAS_BALANCE');
    expect(() => assertNoBalance({ byMember: { mem_02: { net: 0, hasPending: false } } }, 'mem_02')).not.toThrow();
    expect(() => assertNoBalance(null, 'mem_02')).not.toThrow();
  });

  it('chỉ Admin qua được requireAdmin', () => {
    expect(requireAdmin(group, 'uid_1').memberId).toBe('mem_01');
    expect(() => requireAdmin(group, 'uid_2')).toThrow('ADMIN_REQUIRED');
    expect(() => requireAdmin(group, 'uid_x')).toThrow('NOT_GROUP_MEMBER');
  });
});

describe('DTO', () => {
  it('chỉ Admin thấy mã mời', () => {
    expect(toGroupDto('g1', group, 'uid_1', 'https://gombill.app').inviteDeepLink).toBe('https://gombill.app/join/DL7K2Q');
    expect(toGroupDto('g1', group, 'uid_2', 'https://gombill.app').inviteCode).toBeUndefined();
  });
});

describe('BR-14c + K3 — vòng đời link nhận hồ sơ khách', () => {
  const DAY = 24 * 3_600_000;
  const now = Date.parse('2026-12-14T02:00:00Z');

  it('hết hạn sau đúng 7 ngày', () => {
    expect(CLAIM_TTL_MS).toBe(7 * DAY);
    expect(claimLifetime(now).expiresAtMs).toBe(now + 7 * DAY);
  });

  it('TTL xóa document 30 ngày sau khi hết hạn (tổng 37 ngày kể từ lúc tạo)', () => {
    const { expiresAtMs, purgeAtMs } = claimLifetime(now);
    expect(CLAIM_PURGE_AFTER_MS).toBe(30 * DAY);
    expect(purgeAtMs - expiresAtMs).toBe(30 * DAY);
    expect(purgeAtMs).toBe(now + 37 * DAY);
  });

  it('purgeAt luôn sau expiresAt, để link hết hạn vẫn còn bản ghi tra vết', () => {
    for (const t of [0, now, now + 123_456]) {
      const l = claimLifetime(t);
      expect(l.purgeAtMs).toBeGreaterThan(l.expiresAtMs);
      expect(l.expiresAtMs).toBeGreaterThan(t);
    }
  });
});
