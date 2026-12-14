import { MAX_TOTAL } from '@gombill/domain-core';
import { z } from 'zod';

/** BR-01: số nguyên VND > 0, tối đa 10 tỷ. */
export const Money = z.int().positive().max(MAX_TOTAL);
export const SignedMoney = z.int();
export const Id = z.string().min(1).max(64);
/** ISO-8601 UTC, vd 2026-12-14T02:00:00Z */
export const IsoDateTime = z.iso.datetime({ offset: true });
export const Version = z.int().positive();

/**
 * Bảng mã lỗi nghiệp vụ → HTTP status (docs/03 mục 1.2).
 * Thêm mã = tương thích; FE phải có nhánh mặc định cho mã lạ.
 */
export const ERROR_CODES = {
  UNAUTHENTICATED: 401,
  NOT_GROUP_MEMBER: 403,
  ADMIN_REQUIRED: 403,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  IDEMPOTENCY_CONFLICT: 409,
  DISPLAY_NAME_TAKEN: 409,
  ALREADY_MEMBER: 409,
  SETTLEMENT_PENDING_EXISTS: 409,
  INVALID_STATE: 409,
  CLAIM_LINK_INVALID: 410,
  VERSION_MISMATCH: 412,
  VALIDATION_FAILED: 422,
  SPLIT_SUM_MISMATCH: 422,
  AMOUNT_EXCEEDS_SUGGESTION: 422,
  PAYEE_NO_BANK_ACCOUNT: 422,
  PAYMENT_TOKEN_INVALID: 422,
  MEMBER_HAS_BALANCE: 422,
  GROUP_ARCHIVED: 422,
  RATE_LIMITED: 429,
  INTERNAL: 500,
} as const;

export type ErrorCode = keyof typeof ERROR_CODES;
export const ErrorCodeSchema = z.enum(Object.keys(ERROR_CODES) as [ErrorCode, ...ErrorCode[]]);

export const FieldError = z.object({ field: z.string(), message: z.string() });

/** RFC 9457 application/problem+json */
export const ProblemDetails = z.object({
  type: z.string(),
  title: z.string(),
  status: z.int(),
  code: z.string(),
  detail: z.string().optional(),
  traceId: z.string().optional(),
  errors: z.array(FieldError).optional(),
});
export type ProblemDetails = z.infer<typeof ProblemDetails>;

export const PaginationQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.string().optional(),
});
export type PaginationQuery = z.infer<typeof PaginationQuery>;

export const paginated = <T extends z.ZodType>(item: T) =>
  z.object({ items: z.array(item), nextCursor: z.string().nullable() });

export const ImageContentType = z.enum(['image/jpeg', 'image/png', 'image/heic']);
/** US-06 AC4: ảnh ≤ 5MB */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export const UploadUrlRequest = z.object({
  contentType: ImageContentType,
  sizeBytes: z.int().positive().max(MAX_IMAGE_BYTES),
});
export type UploadUrlRequest = z.infer<typeof UploadUrlRequest>;

export const Ok = z.object({ ok: z.literal(true) });
