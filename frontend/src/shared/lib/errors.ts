import { ERROR_CODES, type ErrorCode, type ProblemDetails } from '@gombill/contracts';
import {
  DEFAULT_PAYEE_NAME,
  errorMessages,
  NETWORK_ERROR_MESSAGE,
  RATE_LIMITED_FALLBACK,
  SPLIT_SUM_MISMATCH_FALLBACK,
  t,
} from '@/i18n/vi';
import { formatVnd } from './money';

function nonEmptyParam(value: string | number | undefined): string | null {
  if (value === undefined) return null;
  const text = String(value).trim();
  return text ? text : null;
}

/**
 * Lỗi thống nhất cho UI (FE-01 mục 3.3): đọc RFC 9457 problem+json từ API,
 * map `code` → câu tiếng Việt, giữ lỗi theo ô (`fieldErrors`) cho form.
 */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode | 'NETWORK',
    readonly fieldErrors: Record<string, string>,
    readonly problem: ProblemDetails | null,
    readonly retryAfterSeconds: number | null,
  ) {
    super(code);
    this.name = 'ApiError';
  }

  /** Câu hiển thị cho người dùng; `params` điền {amount}, {name}, {hours} */
  userMessage(params: Record<string, string | number> = {}): string {
    if (this.code === 'NETWORK') return NETWORK_ERROR_MESSAGE;
    if (this.code === 'AMOUNT_EXCEEDS_SUGGESTION') {
      const amount = nonEmptyParam(params.amount);
      if (amount) return t(errorMessages[this.code], { amount });
      const raw = this.fieldErrors.amount;
      const max = raw && /^\d+$/.test(raw) ? Number(raw) : NaN;
      if (max === 0) return 'Hiện không có khoản cần thanh toán giữa hai thành viên này.';
      if (!Number.isSafeInteger(max)) return 'Số tiền vượt quá mức gợi ý. Hãy kiểm tra lại công nợ.';
      return t(errorMessages[this.code], { amount: formatVnd(max) });
    }
    if (this.code === 'SPLIT_SUM_MISMATCH') {
      const amount = nonEmptyParam(params.amount);
      return amount ? t(errorMessages[this.code], { amount }) : SPLIT_SUM_MISMATCH_FALLBACK;
    }
    if (this.code === 'PAYEE_NO_BANK_ACCOUNT') {
      const name = nonEmptyParam(params.name) ?? DEFAULT_PAYEE_NAME;
      return t(errorMessages[this.code], { name });
    }
    if (this.code === 'RATE_LIMITED') {
      const provided = nonEmptyParam(params.hours);
      const hours = provided ?? (this.retryAfterSeconds && this.retryAfterSeconds > 0
        ? String(Math.ceil(this.retryAfterSeconds / 3600))
        : null);
      return hours ? t(errorMessages[this.code], { hours }) : RATE_LIMITED_FALLBACK;
    }
    return t(errorMessages[this.code], params);
  }

  /** Người dùng không còn trong nhóm → về Dashboard (FE-02 mục 5) */
  get isMembershipLost(): boolean {
    return this.code === 'NOT_GROUP_MEMBER';
  }
}

const isErrorCode = (v: unknown): v is ErrorCode => typeof v === 'string' && v in ERROR_CODES;

export async function toApiError(response: Response | undefined, body?: unknown): Promise<ApiError> {
  if (!response) return new ApiError(0, 'NETWORK', {}, null, null);
  let problem: ProblemDetails | null = null;
  const raw = body ?? (await response.clone().json().catch(() => null));
  if (raw && typeof raw === 'object' && 'code' in raw) problem = raw as ProblemDetails;
  const rawCode = problem?.code;
  const code = isErrorCode(rawCode) ? rawCode : 'INTERNAL';
  const fieldErrors = Object.fromEntries((problem?.errors ?? []).map((e) => [e.field, e.message]));
  const retryAfter = Number(response.headers.get('Retry-After'));
  return new ApiError(response.status, code, fieldErrors, problem, Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : null);
}

/** Lỗi listener Firestore `permission-denied` cũng nghĩa là đã rời nhóm */
export function isPermissionDenied(error: { code?: string } | undefined): boolean {
  return error?.code === 'permission-denied';
}

export function latestMutationError(
  ...mutations: readonly { error?: unknown; submittedAt?: number }[]
): unknown {
  let latest: { error?: unknown; submittedAt?: number } | undefined;
  for (const m of mutations) {
    const at = m.submittedAt ?? 0;
    const latestAt = latest?.submittedAt ?? 0;
    if (!latest || at > latestAt || (at === latestAt && !latest.error && m.error)) {
      latest = m;
    }
  }
  return latest?.error;
}
