/**
 * Lỗi vi phạm quy tắc nghiệp vụ trong domain-core.
 * `message` giữ dạng `CODE` hoặc `CODE:chi_tiết` (vd `SPLIT_SUM_MISMATCH:10000`) như tài liệu BE-03.
 */
export type DomainRuleCode =
  | 'INVALID_TOTAL'
  | 'EMPTY_SPLIT'
  | 'INVALID_WEIGHT'
  | 'INVALID_AMOUNT'
  | 'DUPLICATE_MEMBER'
  | 'SPLIT_SUM_MISMATCH'
  | 'PERCENT_SUM_MISMATCH'
  | 'INVALID_PERCENT'
  | 'LEDGER_INVARIANT_BROKEN';

export class DomainRuleError extends Error {
  readonly code: DomainRuleCode;
  /** Với SPLIT_SUM_MISMATCH: số tiền còn thiếu (dương) hoặc thừa (âm). */
  readonly diff?: number;

  constructor(code: DomainRuleCode, diff?: number) {
    super(diff === undefined ? code : `${code}:${diff}`);
    this.name = 'DomainRuleError';
    this.code = code;
    if (diff !== undefined) this.diff = diff;
  }
}

export function isDomainRuleError(e: unknown): e is DomainRuleError {
  return e instanceof DomainRuleError;
}
