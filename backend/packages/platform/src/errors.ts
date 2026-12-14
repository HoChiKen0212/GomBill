import {
  Catch,
  HttpException,
  type ArgumentsHost,
  type ExceptionFilter,
  type LoggerService,
} from '@nestjs/common';
import { ERROR_CODES, type ErrorCode, type ProblemDetails } from '@gombill/contracts';
import { isDomainRuleError, type DomainRuleError } from '@gombill/domain-core';
import type { Response } from 'express';
import { ZodError } from 'zod';
import { currentTraceId } from './context.js';

const TITLES: Record<ErrorCode, string> = {
  UNAUTHENTICATED: 'Chưa đăng nhập hoặc phiên đã hết hạn',
  NOT_GROUP_MEMBER: 'Bạn không thuộc nhóm này',
  ADMIN_REQUIRED: 'Thao tác cần quyền Admin',
  FORBIDDEN: 'Bạn không có quyền thực hiện thao tác này',
  NOT_FOUND: 'Không tìm thấy',
  IDEMPOTENCY_CONFLICT: 'Idempotency-Key đã dùng cho nội dung khác',
  DISPLAY_NAME_TAKEN: 'Tên hiển thị đã có trong nhóm',
  ALREADY_MEMBER: 'Bạn đã là thành viên nhóm',
  SETTLEMENT_PENDING_EXISTS: 'Đã có khoản thanh toán đang chờ xác nhận',
  INVALID_STATE: 'Trạng thái hiện tại không cho phép thao tác này',
  CLAIM_LINK_INVALID: 'Link nhận hồ sơ đã dùng hoặc hết hạn',
  VERSION_MISMATCH: 'Dữ liệu đã bị người khác sửa',
  VALIDATION_FAILED: 'Dữ liệu không hợp lệ',
  SPLIT_SUM_MISMATCH: 'Tổng phần chia không khớp tổng tiền',
  AMOUNT_EXCEEDS_SUGGESTION: 'Số tiền vượt quá gợi ý thanh toán',
  PAYEE_NO_BANK_ACCOUNT: 'Người nhận chưa khai báo tài khoản ngân hàng',
  PAYMENT_TOKEN_INVALID: 'Mã thanh toán không hợp lệ hoặc đã hết hạn',
  MEMBER_HAS_BALANCE: 'Thành viên còn số dư hoặc khoản chờ xác nhận',
  GROUP_ARCHIVED: 'Nhóm đã được lưu trữ',
  RATE_LIMITED: 'Bạn thao tác quá nhanh, vui lòng thử lại sau',
  INTERNAL: 'Lỗi hệ thống',
};

export interface FieldErrorItem {
  field: string;
  message: string;
}

/** Lỗi nghiệp vụ — ProblemFilter đổi thành application/problem+json theo bảng mã lỗi. */
export class AppError extends Error {
  readonly status: number;

  constructor(
    readonly code: ErrorCode,
    readonly detail?: string,
    readonly options: { errors?: FieldErrorItem[]; headers?: Record<string, string> } = {},
  ) {
    super(detail ? `${code}: ${detail}` : code);
    this.name = 'AppError';
    this.status = ERROR_CODES[code];
  }
}

const vnd = (n: number) => `${new Intl.NumberFormat('vi-VN').format(n)}đ`;

export function fromDomainRuleError(e: DomainRuleError): AppError {
  switch (e.code) {
    case 'SPLIT_SUM_MISMATCH':
      return new AppError(
        'SPLIT_SUM_MISMATCH',
        e.diff !== undefined ? (e.diff > 0 ? `Còn thiếu ${vnd(e.diff)}` : `Thừa ${vnd(-e.diff)}`) : undefined,
        { errors: [{ field: 'split', message: String(e.diff ?? '') }] },
      );
    case 'PERCENT_SUM_MISMATCH':
      return new AppError('SPLIT_SUM_MISMATCH', 'Tổng phần trăm phải bằng 100%', {
        errors: [{ field: 'split', message: String(e.diff ?? '') }],
      });
    case 'LEDGER_INVARIANT_BROKEN':
      return new AppError('INTERNAL', e.message);
    default:
      return new AppError('VALIDATION_FAILED', e.code, { errors: [{ field: 'split', message: e.code }] });
  }
}

export function zodToAppError(e: ZodError, prefix?: string): AppError {
  return new AppError('VALIDATION_FAILED', undefined, {
    errors: e.issues.map((i) => ({
      field: [prefix, ...i.path.map(String)].filter(Boolean).join('.') || '(root)',
      message: i.message,
    })),
  });
}

const STATUS_TO_CODE: Record<number, ErrorCode> = {
  400: 'VALIDATION_FAILED',
  401: 'UNAUTHENTICATED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'INVALID_STATE',
  412: 'VERSION_MISMATCH',
  413: 'VALIDATION_FAILED',
  422: 'VALIDATION_FAILED',
  429: 'RATE_LIMITED',
};

export function toAppError(err: unknown): AppError {
  if (err instanceof AppError) return err;
  if (err instanceof ZodError) return zodToAppError(err);
  if (isDomainRuleError(err)) return fromDomainRuleError(err);
  if (err instanceof HttpException) {
    const code = STATUS_TO_CODE[err.getStatus()] ?? 'INTERNAL';
    return new AppError(code, err.message);
  }
  return new AppError('INTERNAL');
}

/** Bộ lọc toàn cục: mọi lỗi → RFC 9457 problem+json có `code` và `traceId`. */
@Catch()
export class ProblemFilter implements ExceptionFilter {
  constructor(private readonly logger: LoggerService) {}

  catch(exception: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    const appError = toAppError(exception);

    if (appError.status >= 500) {
      this.logger.error(exception instanceof Error ? exception : String(exception), (exception as Error)?.stack, 'ProblemFilter');
    }

    const body: ProblemDetails = {
      type: `https://docs.gombill.app/errors/${appError.code.toLowerCase().replace(/_/g, '-')}`,
      title: TITLES[appError.code],
      status: appError.status,
      code: appError.code,
      ...(appError.detail && appError.status < 500 ? { detail: appError.detail } : {}),
      ...(currentTraceId() ? { traceId: currentTraceId() } : {}),
      ...(appError.options.errors?.length ? { errors: appError.options.errors } : {}),
    };

    for (const [k, v] of Object.entries(appError.options.headers ?? {})) res.setHeader(k, v);
    res.status(appError.status).type('application/problem+json').send(JSON.stringify(body));
  }
}
