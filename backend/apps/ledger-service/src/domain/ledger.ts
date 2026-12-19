import type { BalancesResponse, PendingItem, Settlement, SettlementMethod, SettlementStatus } from '@gombill/contracts';
import {
  applyDelta,
  assertZeroSum,
  compactBalances,
  diffBalances,
  expenseContribution,
  settlementContribution,
  simplifyDebts,
  suggestedAmount,
  type Balances,
  type ExpenseLike,
  type Split,
  type Transfer,
} from '@gombill/domain-core';
import { AppError, iso, toIso } from '@gombill/platform';
import { Timestamp } from 'firebase-admin/firestore';

export interface PendingDoc {
  settlementId: string;
  from: string;
  to: string;
  amount: number;
  createdAt: Timestamp;
}

/** ledger-db/balances/{groupId} — document app nghe realtime cho tab Công nợ (BE-03 mục 2.4). */
export interface BalancesDoc {
  memberUids: string[];
  net: Balances;
  provisional: Balances;
  suggestions: Transfer[];
  pending: PendingDoc[];
  debtSince: Record<string, Timestamp>;
  lastExpenseVersionAt: Timestamp | null;
  version: number;
  updatedAt: Timestamp | null;
}

/** expenseSnapshots/{groupId}_{expenseId} — đóng góp hiện tại của khoản chi vào số dư. */
export interface ExpenseSnapshotDoc {
  groupId: string;
  expenseId: string;
  version: number;
  deleted: boolean;
  paidBy: string;
  totalAmount: number;
  splits: Split[];
}

export interface SettlementDoc {
  fromMemberId: string;
  toMemberId: string;
  amount: number;
  method: SettlementMethod;
  status: SettlementStatus;
  createdByUid: string;
  recordedByUid: string | null;
  rejectReason: string | null;
  note: string | null;
  /** Ảnh chụp màn hình chuyển khoản (tùy chọn); bản ghi cũ không có trường này */
  proofPath?: string | null;
  statusHistory: { status: SettlementStatus; at: Timestamp; byUid: string }[];
  version: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export function emptyBalances(memberUids: string[] = []): BalancesDoc {
  return {
    memberUids,
    net: {},
    provisional: {},
    suggestions: [],
    pending: [],
    debtSince: {},
    lastExpenseVersionAt: null,
    version: 0,
    updatedAt: null,
  };
}

/**
 * Tính lại phần suy diễn: kiểm tra bất biến Σ=0 (BR-07), gợi ý trên số dư TẠM TÍNH (BR-09),
 * cập nhật debtSince (âm lần đầu → ghi thời điểm; về ≥ 0 → xóa) phục vụ BR-16.
 */
export function recompute(state: BalancesDoc, now: Timestamp): BalancesDoc {
  const net = compactBalances(state.net);
  const provisional = compactBalances(state.provisional);
  assertZeroSum(net);
  assertZeroSum(provisional);
  const debtSince: Record<string, Timestamp> = {};
  for (const [id, v] of Object.entries(provisional)) {
    if (v < 0) debtSince[id] = state.debtSince[id] ?? now;
  }
  return { ...state, net, provisional, suggestions: simplifyDebts(provisional), debtSince, version: state.version + 1, updatedAt: now };
}

export function snapshotToExpense(s: ExpenseSnapshotDoc | null): ExpenseLike | null {
  return s ? { paidBy: s.paidBy, totalAmount: s.totalAmount, splits: s.splits, deleted: s.deleted } : null;
}

/** delta = contribution(new) − contribution(old), áp vào cả net và provisional. */
export function applyExpenseChange(state: BalancesDoc, before: ExpenseLike | null, after: ExpenseLike | null): BalancesDoc {
  const delta = diffBalances(expenseContribution(after), expenseContribution(before));
  return { ...state, net: applyDelta(state.net, delta), provisional: applyDelta(state.provisional, delta) };
}

export type SettlementTransition = 'REQUESTED' | 'CONFIRMED_FROM_PENDING' | 'RECORDED' | 'REVOKED';

/**
 * PENDING → cộng vào provisional · CONFIRMED (từ PENDING) → cộng vào net ·
 * ghi nhận tiền mặt → cộng cả hai · REJECTED/CANCELLED → trừ khỏi provisional.
 */
export function applySettlement(
  state: BalancesDoc,
  s: { settlementId: string; fromMemberId: string; toMemberId: string; amount: number; createdAt: Timestamp },
  transition: SettlementTransition,
): BalancesDoc {
  const c = settlementContribution(s);
  const withoutPending = state.pending.filter((p) => p.settlementId !== s.settlementId);
  switch (transition) {
    case 'REQUESTED':
      return {
        ...state,
        provisional: applyDelta(state.provisional, c),
        pending: [...withoutPending, { settlementId: s.settlementId, from: s.fromMemberId, to: s.toMemberId, amount: s.amount, createdAt: s.createdAt }],
      };
    case 'CONFIRMED_FROM_PENDING':
      return { ...state, net: applyDelta(state.net, c), pending: withoutPending };
    case 'RECORDED':
      return { ...state, net: applyDelta(state.net, c), provisional: applyDelta(state.provisional, c) };
    case 'REVOKED':
      return { ...state, provisional: applyDelta(state.provisional, c, -1), pending: withoutPending };
  }
}

/** BR-11: 0 < amount ≤ số gợi ý của chính người nợ tới chủ nợ. */
export function assertWithinSuggestion(state: BalancesDoc, from: string, to: string, amount: number): void {
  const max = suggestedAmount(state.suggestions, from, to);
  if (amount <= 0 || amount > max) {
    throw new AppError('AMOUNT_EXCEEDS_SUGGESTION', max > 0 ? `Tối đa ${max}` : 'Không có gợi ý thanh toán cho cặp này', {
      errors: [{ field: 'amount', message: String(max) }],
    });
  }
}

export interface RecordActor {
  /** memberId của người gọi */
  memberId: string;
  isAdmin: boolean;
}

export interface RecordParty {
  memberId: string;
  /** User đang hoạt động (có userId), không phải khách */
  isUser: boolean;
}

/**
 * BR-12 — ai được ghi nhận thanh toán tiền mặt và khoản đó vào trạng thái nào:
 * - Admin; chủ nợ là User tự ghi; người nợ (User) ghi cho chủ nợ là khách → CONFIRMED ngay.
 * - Người nợ (User) ghi cho chủ nợ là User (vd chủ nợ chưa có ngân hàng, FE chuyển từ màn QR
 *   sang "Ghi nhận tiền mặt") → PENDING: chủ nợ xác nhận/từ chối như BR-13, để người nợ
 *   không tự xóa nợ một phía.
 * - Còn lại (người ngoài cặp, hai bên đều là khách mà người gọi không phải Admin) → FORBIDDEN.
 */
export function recordOutcome(actor: RecordActor, from: RecordParty, to: RecordParty): 'CONFIRMED' | 'PENDING' {
  if (actor.isAdmin) return 'CONFIRMED';
  if (to.isUser && actor.memberId === to.memberId) return 'CONFIRMED';
  if (from.isUser && actor.memberId === from.memberId) return to.isUser ? 'PENDING' : 'CONFIRMED';
  throw new AppError('FORBIDDEN', 'Bạn không được ghi nhận khoản này');
}

/** Ảnh chuyển khoản phải nằm trong thư mục của nhóm, tên do proofUploadUrl sinh (ULID). */
export function assertProofPath(groupId: string, proofPath: string | null | undefined): void {
  if (!proofPath) return;
  if (!new RegExp(`^proofs/${groupId}/[0-9A-Z]{26}\\.(jpg|png|heic)$`).test(proofPath)) {
    throw new AppError('VALIDATION_FAILED', 'proofPath không hợp lệ', { errors: [{ field: 'proofPath', message: 'invalid' }] });
  }
}

/**
 * Ảnh chuyển khoản có thể lộ số tài khoản, số dư → chỉ người nợ, chủ nợ và Admin được xem
 * (chặt hơn ảnh hóa đơn, vốn mọi thành viên đều xem được).
 */
export function assertCanViewProof(actor: RecordActor, s: Pick<SettlementDoc, 'fromMemberId' | 'toMemberId'>): void {
  if (actor.isAdmin || actor.memberId === s.fromMemberId || actor.memberId === s.toMemberId) return;
  throw new AppError('FORBIDDEN', 'Chỉ hai bên của khoản thanh toán và Admin được xem ảnh chuyển khoản');
}

/** BR-13b: mỗi cặp (người nợ → chủ nợ) tối đa 1 tất toán PENDING. */
export function assertNoPendingForPair(state: BalancesDoc, from: string, to: string): void {
  if (state.pending.some((p) => p.from === from && p.to === to)) throw new AppError('SETTLEMENT_PENDING_EXISTS');
}

export interface MemberBalanceChange {
  memberId: string;
  net: number;
  hasPending: boolean;
}

const hasPending = (s: BalancesDoc, id: string) => s.pending.some((p) => p.from === id || p.to === id);

/** Thành viên có net hoặc trạng thái "đang chờ" thay đổi → phát ledger.member_balance_changed. */
export function memberBalanceChanges(before: BalancesDoc, after: BalancesDoc): MemberBalanceChange[] {
  const ids = new Set([
    ...Object.keys(before.net),
    ...Object.keys(after.net),
    ...before.pending.flatMap((p) => [p.from, p.to]),
    ...after.pending.flatMap((p) => [p.from, p.to]),
  ]);
  const out: MemberBalanceChange[] = [];
  for (const id of ids) {
    const b = { net: before.net[id] ?? 0, hp: hasPending(before, id) };
    const a = { net: after.net[id] ?? 0, hp: hasPending(after, id) };
    if (a.net !== b.net || a.hp !== b.hp) out.push({ memberId: id, net: a.net, hasPending: a.hp });
  }
  return out;
}

/** Tính lại toàn bộ từ nguồn (job đối soát): Σ khoản chi + tất toán CONFIRMED (+ PENDING cho tạm tính). */
export function rebuildFromSources(
  expenses: ExpenseSnapshotDoc[],
  settlements: (Pick<SettlementDoc, 'fromMemberId' | 'toMemberId' | 'amount' | 'status'>)[],
): { net: Balances; provisional: Balances } {
  let net: Balances = {};
  for (const e of expenses) net = applyDelta(net, expenseContribution(snapshotToExpense(e)));
  let provisional = { ...net };
  for (const s of settlements) {
    const c = settlementContribution(s);
    if (s.status === 'CONFIRMED') {
      net = applyDelta(net, c);
      provisional = applyDelta(provisional, c);
    } else if (s.status === 'PENDING') {
      provisional = applyDelta(provisional, c);
    }
  }
  return { net: compactBalances(net), provisional: compactBalances(provisional) };
}

export function pendingToDto(p: PendingDoc): PendingItem {
  return { settlementId: p.settlementId, from: p.from, to: p.to, amount: p.amount, createdAt: iso(p.createdAt) };
}

export function toBalancesDto(groupId: string, b: BalancesDoc): BalancesResponse {
  return {
    groupId,
    net: b.net,
    provisional: b.provisional,
    suggestions: b.suggestions,
    pending: b.pending.map(pendingToDto),
    debtSince: Object.fromEntries(Object.entries(b.debtSince).map(([k, v]) => [k, iso(v)])),
    lastExpenseVersionAt: toIso(b.lastExpenseVersionAt),
    version: b.version,
    updatedAt: toIso(b.updatedAt),
  };
}

export function toSettlementDto(groupId: string, settlementId: string, s: SettlementDoc): Settlement {
  return {
    settlementId,
    groupId,
    fromMemberId: s.fromMemberId,
    toMemberId: s.toMemberId,
    amount: s.amount,
    method: s.method,
    status: s.status,
    createdByUid: s.createdByUid,
    recordedByUid: s.recordedByUid,
    rejectReason: s.rejectReason,
    note: s.note,
    proofPath: s.proofPath ?? null,
    statusHistory: s.statusHistory.map((h) => ({ status: h.status, at: iso(h.at), byUid: h.byUid })),
    version: s.version,
    createdAt: iso(s.createdAt),
    updatedAt: iso(s.updatedAt),
  };
}
