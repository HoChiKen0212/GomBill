import { MAX_IMAGE_BYTES } from '@gombill/contracts';
import { afterAll, describe, expect, it } from 'vitest';
import { AppError, firebaseStorage, requireUploadedImage, StorageService } from '../src/index.js';

/**
 * Chạy với Storage emulator thật: FIREBASE_STORAGE_EMULATOR_HOST=127.0.0.1:9199 STORAGE_BUCKET=demo-gombill.appspot.com
 * GCLOUD_PROJECT=demo-gombill pnpm --filter @gombill/platform test. Không có emulator thì bỏ qua.
 */
const enabled = !!process.env.FIREBASE_STORAGE_EMULATOR_HOST;
const prefix = `receipts/emulator-test/${Date.now()}`;

describe.runIf(enabled)('requireUploadedImage với Storage emulator', () => {
  const storage = new StorageService();
  const bucket = () => firebaseStorage().bucket(process.env.STORAGE_BUCKET);
  const put = (name: string, bytes: number, contentType: string) =>
    bucket().file(`${prefix}/${name}`).save(Buffer.alloc(bytes, 1), { contentType, resumable: false });
  const code = (e: unknown) => (e as AppError).options.errors?.[0]?.message;

  afterAll(async () => {
    await bucket().deleteFiles({ prefix });
  });

  it('metadata đọc đúng dung lượng và Content-Type; chưa có → null', async () => {
    await put('ok.jpg', 2048, 'image/jpeg');
    expect(await storage.metadata(`${prefix}/ok.jpg`)).toEqual({ size: 2048, contentType: 'image/jpeg' });
    expect(await storage.metadata(`${prefix}/missing.jpg`)).toBeNull();
  });

  it('hợp lệ → qua', async () => {
    await expect(requireUploadedImage(storage, `${prefix}/ok.jpg`, 'receiptPath')).resolves.toBeUndefined();
    expect(await storage.exists(`${prefix}/ok.jpg`)).toBe(true);
  });

  it('chưa upload → not_uploaded', async () => {
    const e = await requireUploadedImage(storage, `${prefix}/missing.jpg`, 'receiptPath').catch((x: unknown) => x);
    expect(code(e)).toBe('not_uploaded');
  });

  it('quá 5MB → too_large và object bị xóa', async () => {
    await put('big.jpg', MAX_IMAGE_BYTES + 1, 'image/jpeg');
    const e = await requireUploadedImage(storage, `${prefix}/big.jpg`, 'receiptPath').catch((x: unknown) => x);
    expect(code(e)).toBe('too_large');
    expect(await storage.exists(`${prefix}/big.jpg`)).toBe(false);
  });

  it('sai Content-Type → invalid_type và object bị xóa', async () => {
    await put('doc.jpg', 1024, 'application/pdf');
    const e = await requireUploadedImage(storage, `${prefix}/doc.jpg`, 'receiptPath').catch((x: unknown) => x);
    expect(code(e)).toBe('invalid_type');
    expect(await storage.exists(`${prefix}/doc.jpg`)).toBe(false);
  });
});
