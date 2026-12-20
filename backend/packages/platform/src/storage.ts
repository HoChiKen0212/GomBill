import { Injectable } from '@nestjs/common';
import { optionalEnv } from './config.js';
import { firebaseStorage } from './firebase.js';

export interface ObjectMetadata {
  size: number;
  contentType: string | null;
}

export interface SignedUrl {
  url: string;
  expiresAt: string;
}

/** Tiền tố URL dev-gateway dùng để proxy Storage emulator (scripts/dev-gateway.ts). */
export const DEV_STORAGE_PROXY_PREFIX = '/__storage/o/';

/**
 * BE-01 mục 6. Trên Cloud Run, service account cần quyền `iam.serviceAccounts.signBlob` trên chính nó.
 * Emulator không ký được URL, điện thoại không tới được 127.0.0.1 và emulator chỉ nhận POST → đi qua dev-gateway.
 */
@Injectable()
export class StorageService {
  private readonly bucketName = optionalEnv('STORAGE_BUCKET');
  private readonly ttlMs = 10 * 60 * 1000;

  private bucket() {
    return this.bucketName ? firebaseStorage().bucket(this.bucketName) : firebaseStorage().bucket();
  }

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

  /** Dung lượng và Content-Type thật của object; null nếu chưa có. Chạy được cả với emulator. */
  async metadata(path: string): Promise<ObjectMetadata | null> {
    try {
      const [meta] = await this.bucket().file(path).getMetadata();
      return { size: Number(meta.size ?? 0), contentType: meta.contentType ?? null };
    } catch (e) {
      if ((e as { code?: number }).code === 404) return null;
      throw e;
    }
  }

  async delete(path: string): Promise<void> {
    await this.bucket().file(path).delete({ ignoreNotFound: true });
  }
}
