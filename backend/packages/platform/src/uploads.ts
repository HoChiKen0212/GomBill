import { ImageContentType, MAX_IMAGE_BYTES } from '@gombill/contracts';
import { AppError } from './errors.js';
import type { ObjectMetadata, StorageService } from './storage.js';

export type UploadedImageProblem = 'not_uploaded' | 'too_large' | 'invalid_type';

/**
 * US-06 AC4: kiểm tra trên file thật, vì `sizeBytes` lúc xin upload URL do client tự khai và signed URL
 * không giới hạn dung lượng.
 */
export function uploadedImageProblem(meta: ObjectMetadata | null): UploadedImageProblem | null {
  if (!meta) return 'not_uploaded';
  const type = (meta.contentType ?? '').split(';')[0]!.trim().toLowerCase();
  if (!ImageContentType.safeParse(type).success) return 'invalid_type';
  if (meta.size <= 0 || meta.size > MAX_IMAGE_BYTES) return 'too_large';
  return null;
}

const MESSAGES: Record<UploadedImageProblem, string> = {
  not_uploaded: 'Chưa tải ảnh lên',
  too_large: 'Ảnh vượt quá 5MB',
  invalid_type: 'Ảnh phải là JPG, PNG hoặc HEIC',
};

/**
 * Ảnh phải tồn tại, ≤ MAX_IMAGE_BYTES và đúng ImageContentType; sai thì xóa object (không để rác trong bucket)
 * rồi trả VALIDATION_FAILED với errors[].message là mã lỗi.
 */
export async function requireUploadedImage(storage: StorageService, path: string, field: string): Promise<void> {
  const problem = uploadedImageProblem(await storage.metadata(path));
  if (!problem) return;
  if (problem !== 'not_uploaded') await storage.delete(path);
  throw new AppError('VALIDATION_FAILED', MESSAGES[problem], { errors: [{ field, message: problem }] });
}
