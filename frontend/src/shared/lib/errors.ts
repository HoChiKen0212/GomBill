import { ERROR_CODES, type ErrorCode, type ProblemDetails } from '@gombill/contracts';
import { errorMessages, NETWORK_ERROR_MESSAGE, t } from '@/i18n/vi';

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
    const hours = this.retryAfterSeconds ? Math.ceil(this.retryAfterSeconds / 3600) : '';
    return t(errorMessages[this.code], { hours, ...params });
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
