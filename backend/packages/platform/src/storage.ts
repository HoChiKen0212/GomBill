import { Injectable } from '@nestjs/common';
import { optionalEnv } from './config.js';
import { firebaseStorage } from './firebase.js';

export interface SignedUrl {
  url: string;
  expiresAt: string;
}

/** Tiền tố URL dev-gateway dùng để proxy Storage emulator (scripts/dev-gateway.ts). */
export const DEV_STORAGE_PROXY_PREFIX = '/__storage/o/';

/**
 * Signed URL v4 (10 phút) cho Cloud Storage — bucket private (BE-01 mục 6).
 * Trên Cloud Run, service account cần quyền `iam.serviceAccounts.signBlob` trên chính nó.
 *
 * Ở local (có FIREBASE_STORAGE_EMULATOR_HOST) emulator không ký được URL, và gọi thẳng emulator
 * cũng không được: điện thoại không tới được 127.0.0.1 của máy dev, emulator chỉ nhận POST (app
 * PUT như với signed URL thật), và storage.rules chặn mọi lượt đọc từ client. Vì vậy trả về URL qua
 * dev-gateway (`STORAGE_EMULATOR_PUBLIC_URL`, mặc định http://localhost:3000); gateway đổi host theo
 * request của app, chuyển PUT thành upload của emulator và phục vụ ảnh.
 */
@Injectable()
export class StorageService {
  private readonly bucketName = optionalEnv('STORAGE_BUCKET');
  private readonly ttlMs = 10 * 60 * 1000;

  private bucket() {
    return this.bucketName ? firebaseStorage().bucket(this.bucketName) : firebaseStorage().bucket();
  }

  /** URL qua dev-gateway khi chạy với emulator; null khi chạy thật. */
  private emulatorProxyUrl(path: string): string | null {
    if (!optionalEnv('FIREBASE_STORAGE_EMULATOR_HOST')) return null;
    const base = (optionalEnv('STORAGE_EMULATOR_PUBLIC_URL') ?? 'http://localhost:3000').replace(/\/+$/, '');
    return `${base}${DEV_STORAGE_PROXY_PREFIX}${encodeURIComponent(path)}`;
  }

  async uploadUrl(path: string, contentType: string): Promise<SignedUrl> {
    const expires = Date.now() + this.ttlMs;
    const local = this.emulatorProxyUrl(path);
    if (local) return { url: local, expiresAt: new Date(expires).toISOString() };
    const [url] = await this.bucket().file(path).getSignedUrl({ version: 'v4', action: 'write', expires, contentType });
    return { url, expiresAt: new Date(expires).toISOString() };
  }

  async downloadUrl(path: string): Promise<SignedUrl> {
    const expires = Date.now() + this.ttlMs;
    const local = this.emulatorProxyUrl(path);
    if (local) return { url: local, expiresAt: new Date(expires).toISOString() };
    const [url] = await this.bucket().file(path).getSignedUrl({ version: 'v4', action: 'read', expires });
    return { url, expiresAt: new Date(expires).toISOString() };
  }

  async exists(path: string): Promise<boolean> {
    const [exists] = await this.bucket().file(path).exists();
    return exists;
  }
}
