import { describe, expect, it } from 'vitest';
import { defaultFullName, isOwnAvatarPath, normalizeAccountName } from '../src/domain/user.js';

describe('identity domain', () => {
  it('tên mặc định khi bootstrap', () => {
    expect(defaultFullName({ fullName: ' Nguyễn Văn A ', tokenName: 'X', email: 'a@x.com' })).toBe('Nguyễn Văn A');
    expect(defaultFullName({ tokenName: null, email: 'vana@example.com' })).toBe('vana');
    expect(defaultFullName({ tokenName: null, email: null })).toBe('Người dùng GomBill');
  });

  it('tên chủ tài khoản IN HOA, không dấu', () => {
    expect(normalizeAccountName('Nguyễn Văn A')).toBe('NGUYEN VAN A');
  });

  it('chỉ chấp nhận ảnh đại diện của chính mình', () => {
    expect(isOwnAvatarPath('uid_1', 'avatars/uid_1/01J.jpg')).toBe(true);
    expect(isOwnAvatarPath('uid_1', 'avatars/uid_2/01J.jpg')).toBe(false);
    expect(isOwnAvatarPath('uid_1', 'avatars/uid_1/../uid_2/x.jpg')).toBe(false);
  });
});
