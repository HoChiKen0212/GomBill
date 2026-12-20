import { describe, expect, it, vi } from 'vitest';
import { ProfileService } from '../src/application/profile.service.js';

function setup(avatarPath: string | null, status = 'ACTIVE') {
  const get = vi.fn().mockResolvedValue({ uid: 'uid1', status, avatarPath });
  const signed = { url: 'https://example.test/avatar', expiresAt: '2030-01-01T00:00:00Z' };
  const downloadUrl = vi.fn().mockResolvedValue(signed);
  const args = [{ get }, {}, {}, { downloadUrl }] as unknown as ConstructorParameters<typeof ProfileService>;
  return { service: new ProfileService(...args), get, downloadUrl, signed };
}

describe('Xem ảnh đại diện cá nhân', () => {
  it('chỉ ký đường dẫn đã lưu của người đăng nhập', async () => {
    const path = 'avatars/uid1/current.jpg';
    const { service, get, downloadUrl, signed } = setup(path);
    await expect(service.avatarDownloadUrl('uid1')).resolves.toEqual({
      downloadUrl: signed.url, expiresAt: signed.expiresAt,
    });
    expect(get).toHaveBeenCalledWith('uid1', undefined);
    expect(downloadUrl).toHaveBeenCalledWith(path);
  });

  it.each([
    [null, 'ACTIVE'],
    ['avatars/uid2/a.jpg', 'ACTIVE'],
    ['avatars/uid1/../uid2/a.jpg', 'ACTIVE'],
    ['avatars/uid1/a.jpg', 'DELETED'],
  ])('không tạo link cho %s khi trạng thái là %s', async (path, status) => {
    const { service, downloadUrl } = setup(path, status);
    await expect(service.avatarDownloadUrl('uid1')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(downloadUrl).not.toHaveBeenCalled();
  });
});
