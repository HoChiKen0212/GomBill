import { MAX_IMAGE_BYTES } from '@gombill/contracts';
import { describe, expect, it, vi } from 'vitest';
import { AppError, requireUploadedImage, uploadedImageProblem, type ObjectMetadata, type StorageService } from '../src/index.js';

function fakeStorage(meta: ObjectMetadata | null) {
  const del = vi.fn(async () => undefined);
  const storage = { metadata: vi.fn(async () => meta), delete: del } as unknown as StorageService;
  return { storage, del };
}

async function problemOf(meta: ObjectMetadata | null) {
  const { storage, del } = fakeStorage(meta);
  const err = await requireUploadedImage(storage, 'receipts/g1/x.jpg', 'receiptPath').then(
    () => null,
    (e: unknown) => e,
  );
  return { err, deleted: del.mock.calls.length > 0 };
}

describe('US-06 AC4 — kiểm tra ảnh đã tải lên', () => {
  it('phân loại theo metadata thật', () => {
    expect(uploadedImageProblem(null)).toBe('not_uploaded');
    expect(uploadedImageProblem({ size: 1024, contentType: 'image/jpeg' })).toBeNull();
    expect(uploadedImageProblem({ size: MAX_IMAGE_BYTES, contentType: 'image/png' })).toBeNull();
    expect(uploadedImageProblem({ size: 1024, contentType: 'IMAGE/HEIC; charset=binary' })).toBeNull();
    expect(uploadedImageProblem({ size: MAX_IMAGE_BYTES + 1, contentType: 'image/jpeg' })).toBe('too_large');
    expect(uploadedImageProblem({ size: 0, contentType: 'image/jpeg' })).toBe('too_large');
    expect(uploadedImageProblem({ size: 1024, contentType: 'application/pdf' })).toBe('invalid_type');
    expect(uploadedImageProblem({ size: 1024, contentType: null })).toBe('invalid_type');
  });

  it('hợp lệ → không lỗi, không xóa', async () => {
    expect(await problemOf({ size: 2048, contentType: 'image/jpeg' })).toEqual({ err: null, deleted: false });
  });

  it('chưa upload → VALIDATION_FAILED not_uploaded, không có gì để xóa', async () => {
    const { err, deleted } = await problemOf(null);
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).code).toBe('VALIDATION_FAILED');
    expect((err as AppError).options.errors).toEqual([{ field: 'receiptPath', message: 'not_uploaded' }]);
    expect(deleted).toBe(false);
  });

  it('quá 5MB hoặc sai loại → VALIDATION_FAILED và xóa object', async () => {
    const big = await problemOf({ size: MAX_IMAGE_BYTES + 1, contentType: 'image/jpeg' });
    expect((big.err as AppError).options.errors).toEqual([{ field: 'receiptPath', message: 'too_large' }]);
    expect(big.deleted).toBe(true);
    const pdf = await problemOf({ size: 1024, contentType: 'application/pdf' });
    expect((pdf.err as AppError).options.errors).toEqual([{ field: 'receiptPath', message: 'invalid_type' }]);
    expect(pdf.deleted).toBe(true);
  });
});
