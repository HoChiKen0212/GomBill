import { createParamDecorator, type ExecutionContext, type PipeTransform } from '@nestjs/common';
import type { Request } from 'express';
import type { z } from 'zod';
import { AppError, zodToAppError } from './errors.js';

/** `@Body(new ZodPipe(Schema))` — kiểm tra & chuẩn hóa đầu vào bằng schema trong @gombill/contracts. */
export class ZodPipe<T extends z.ZodType> implements PipeTransform<unknown, z.infer<T>> {
  constructor(
    private readonly schema: T,
    private readonly fieldPrefix?: string,
  ) {}

  transform(value: unknown): z.infer<T> {
    const result = this.schema.safeParse(value ?? {});
    if (!result.success) throw zodToAppError(result.error, this.fieldPrefix);
    return result.data;
  }
}

/** Header `Idempotency-Key` (tùy chọn). */
export const IdempotencyKey = createParamDecorator((_: unknown, ctx: ExecutionContext): string | undefined => {
  const value = ctx.switchToHttp().getRequest<Request>().header('idempotency-key');
  if (value === undefined || value === '') return undefined;
  if (value.length > 100) throw new AppError('VALIDATION_FAILED', 'Idempotency-Key quá dài');
  return value;
});

export function parseIfMatch(value: string | undefined): number {
  if (!value) {
    throw new AppError('VALIDATION_FAILED', 'Thiếu header If-Match', {
      errors: [{ field: 'If-Match', message: 'required' }],
    });
  }
  const m = /^(?:W\/)?"?(\d+)"?$/.exec(value.trim());
  if (!m) throw new AppError('VALIDATION_FAILED', 'If-Match phải là version, vd "3"');
  return Number(m[1]);
}

/** Header `If-Match: "<version>"` (bắt buộc) → number. */
export const IfMatch = createParamDecorator((_: unknown, ctx: ExecutionContext): number =>
  parseIfMatch(ctx.switchToHttp().getRequest<Request>().header('if-match')),
);

export function assertVersion(current: number, expected: number): void {
  if (current !== expected) {
    throw new AppError('VERSION_MISMATCH', `Phiên bản hiện tại là ${current}`);
  }
}
