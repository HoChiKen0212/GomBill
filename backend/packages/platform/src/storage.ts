import { Injectable } from '@nestjs/common';
import { optionalEnv } from './config.js';
import { firebaseStorage } from './firebase.js';

export interface SignedUrl {
  url: string;
  expiresAt: string;
}

/**
 * Signed URL v4 (10 phút) cho Cloud Storage — bucket private (BE-01 mục 6).
 * Trên Cloud Run, service account cần quyền `iam.serviceAccounts.signBlob` trên chính nó.
 * Emulator Storage không ký được URL: ở local trả về URL emulator trực tiếp.
 */
@Injectable()
export class StorageService {
  private readonly bucketName = optionalEnv('STORAGE_BUCKET');
  private readonly ttlMs = 10 * 60 * 1000;

  private bucket() {
    return this.bucketName ? firebaseStorage().bucket(this.bucketName) : firebaseStorage().bucket();
  }

  async uploadUrl(path: string, contentType: string): Promise<SignedUrl> {
    const expires = Date.now() + this.ttlMs;
    const emulator = optionalEnv('FIREBASE_STORAGE_EMULATOR_HOST');
    if (emulator) {
      const b = this.bucket().name;
      return {
        url: `http://${emulator}/upload/storage/v1/b/${b}/o?uploadType=media&name=${encodeURIComponent(path)}`,
        expiresAt: new Date(expires).toISOString(),
      };
    }
    const [url] = await this.bucket().file(path).getSignedUrl({ version: 'v4', action: 'write', expires, contentType });
    return { url, expiresAt: new Date(expires).toISOString() };
  }

  async downloadUrl(path: string): Promise<SignedUrl> {
    const expires = Date.now() + this.ttlMs;
    const emulator = optionalEnv('FIREBASE_STORAGE_EMULATOR_HOST');
    if (emulator) {
      const b = this.bucket().name;
      return {
        url: `http://${emulator}/v0/b/${b}/o/${encodeURIComponent(path)}?alt=media`,
        expiresAt: new Date(expires).toISOString(),
      };
    }
    const [url] = await this.bucket().file(path).getSignedUrl({ version: 'v4', action: 'read', expires });
    return { url, expiresAt: new Date(expires).toISOString() };
  }

  async exists(path: string): Promise<boolean> {
    const [exists] = await this.bucket().file(path).exists();
    return exists;
  }
}
