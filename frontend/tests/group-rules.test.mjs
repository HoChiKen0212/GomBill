import { expect, it, vi } from 'vitest';
import { deriveGroupView } from '@/features/groups/realtime/useGroup';
import { parseInviteCode } from '@/features/groups/lib/inviteCode';
import { isBalanceStale } from '@/features/balances/lib/derive';

vi.mock('@/data/refs', () => ({ refs: {} }));
vi.mock('@/data/realtime', () => ({ useLiveDoc: vi.fn() }));
vi.mock('@/features/auth/AuthProvider', () => ({ useDemo: vi.fn(), useUid: vi.fn() }));

const me = { userId: 'u1', status: 'ACTIVE', role: 'ADMIN' };
const other = { userId: 'u2', status: 'ACTIVE', role: 'MEMBER' };
const groupView = members => deriveGroupView({ members: { me, ...members } }, 'u1');

it('admin duy nhất phải cấp quyền cho người dùng khác trước khi rời hoặc tự hạ quyền', () => {
  expect(groupView({ other })).toMatchObject({ isOnlyAdmin: true, mustTransferBeforeLeaving: true });
  expect(groupView({ other: { ...other, role: 'ADMIN' } })).toMatchObject({
    isOnlyAdmin: false, mustTransferBeforeLeaving: false,
  });
  expect(groupView({ me: { ...me, role: 'MEMBER' } }).mustTransferBeforeLeaving).toBe(false);
});

it('khi chỉ còn khách hoặc thành viên đã rời, admin có thể rời nhưng không thể tự hạ quyền', () => {
  const view = groupView({
    guest: { status: 'GUEST', role: 'MEMBER' },
    removed: { ...other, role: 'ADMIN', status: 'REMOVED' },
  });
  expect(view).toMatchObject({ isOnlyAdmin: true, mustTransferBeforeLeaving: false });
});

it('mã mời nhập tay và liên kết QR dùng cùng quy tắc với backend', () => {
  expect(parseInviteCode(' ab12c3 ')).toBe('AB12C3');
  expect(parseInviteCode('https://gombill.app/join/a1b2c3')).toBe('A1B2C3');
  for (const bad of [undefined, '', 'ABCDE', '1234567', 'AB_CD3', 'ABC-12', 'https://example.com/join/AB12C3']) {
    expect(parseInviteCode(bad)).toBeUndefined();
  }
});

it('so sánh lần sửa khoản chi với số dư realtime hoặc REST và xử lý khoản đầu tiên', () => {
  const timestamp = ms => ({ toMillis: () => ms });
  const expense = timestamp(2000);
  expect(isBalanceStale(undefined, null)).toBe(false);
  expect(isBalanceStale(expense, undefined)).toBe(false);
  expect(isBalanceStale(expense, null)).toBe(true);
  expect(isBalanceStale(expense, { lastExpenseVersionAt: null })).toBe(true);
  for (const ms of [1000, 2000, 3000]) {
    for (const lastExpenseVersionAt of [timestamp(ms), new Date(ms).toISOString()]) {
      expect(isBalanceStale(expense, { lastExpenseVersionAt })).toBe(ms < 2000);
    }
  }
});
