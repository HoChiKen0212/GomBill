import { z } from 'zod';
import { Id, IsoDateTime, Money, SignedMoney, Version, paginated } from './common.js';

export const Transfer = z.object({ from: Id, to: Id, amount: Money });
export type Transfer = z.infer<typeof Transfer>;

export const PendingItem = z.object({
  settlementId: Id,
  from: Id,
  to: Id,
  amount: Money,
  createdAt: IsoDateTime,
});
export type PendingItem = z.infer<typeof PendingItem>;

export const BalancesResponse = z.object({
  groupId: Id,
  net: z.record(z.string(), SignedMoney),
  provisional: z.record(z.string(), SignedMoney),
  suggestions: z.array(Transfer),
  pending: z.array(PendingItem),
  debtSince: z.record(z.string(), IsoDateTime),
  lastExpenseVersionAt: IsoDateTime.nullable(),
  version: z.int().min(0),
  updatedAt: IsoDateTime.nullable(),
});
export type BalancesResponse = z.infer<typeof BalancesResponse>;

export const MeSummary = z.object({
  totalOwing: z.int().min(0),
  totalReceiving: z.int().min(0),
  groups: z.array(
    z.object({
      groupId: Id,
      myMemberId: Id,
      net: SignedMoney,
      owing: z.int().min(0),
      receiving: z.int().min(0),
    }),
  ),
});
export type MeSummary = z.infer<typeof MeSummary>;

export const PaymentQrQuery = z.object({
  to: Id,
  amount: z.coerce.number().int().positive(),
});
export type PaymentQrQuery = z.infer<typeof PaymentQrQuery>;

export const PaymentQrResponse = z.object({
  paymentRef: z.string(),
  /** Token ký HMAC (groupId/from/to/amount/expiresAt) — gửi lại khi tạo tất toán. */
  paymentToken: z.string(),
  toMemberId: Id,
  amount: Money,
  bankShortName: z.string(),
  accountNumberMasked: z.string(),
  accountName: z.string(),
  addInfo: z.string(),
  qrImageUrl: z.string(),
  expiresAt: IsoDateTime,
});
export type PaymentQrResponse = z.infer<typeof PaymentQrResponse>;

/**
 * Ảnh chụp màn hình chuyển khoản thành công (tùy chọn): đường dẫn do
 * POST settlement-proofs:upload-url trả về, đã tải ảnh lên trước khi gửi.
 */
export const ProofPath = z.string().max(300);

export const CreateSettlementRequest = z.object({ paymentToken: z.string().min(10), proofPath: ProofPath.nullable().optional() });
export type CreateSettlementRequest = z.infer<typeof CreateSettlementRequest>;

export const RecordSettlementRequest = z.object({
  fromMemberId: Id,
  toMemberId: Id,
  amount: Money,
  note: z.string().max(200).optional(),
  proofPath: ProofPath.nullable().optional(),
});
export type RecordSettlementRequest = z.infer<typeof RecordSettlementRequest>;

export const RejectSettlementRequest = z.object({ reason: z.string().trim().min(1).max(200) });
export type RejectSettlementRequest = z.infer<typeof RejectSettlementRequest>;

export const SettlementStatus = z.enum(['PENDING', 'CONFIRMED', 'REJECTED', 'CANCELLED']);
export type SettlementStatus = z.infer<typeof SettlementStatus>;
export const SettlementMethod = z.enum(['VIETQR', 'CASH']);
export type SettlementMethod = z.infer<typeof SettlementMethod>;

export const Settlement = z.object({
  settlementId: Id,
  groupId: Id,
  fromMemberId: Id,
  toMemberId: Id,
  amount: Money,
  method: SettlementMethod,
  status: SettlementStatus,
  createdByUid: z.string(),
  recordedByUid: z.string().nullable(),
  rejectReason: z.string().nullable(),
  note: z.string().nullable(),
  /** Ảnh chứng từ chuyển khoản; xem qua GET settlements/{id}/proof:download-url (chỉ 2 bên và Admin) */
  proofPath: z.string().nullable(),
  statusHistory: z.array(z.object({ status: SettlementStatus, at: IsoDateTime, byUid: z.string() })),
  version: Version,
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
});
export type Settlement = z.infer<typeof Settlement>;
export const SettlementList = paginated(Settlement);

export const ProofUploadUrlResponse = z.object({
  uploadUrl: z.string(),
  proofPath: z.string(),
  expiresAt: IsoDateTime,
});
export type ProofUploadUrlResponse = z.infer<typeof ProofUploadUrlResponse>;

export const ReconcileResult = z.object({
  checked: z.int(),
  mismatched: z.array(z.object({ groupId: Id, fixed: z.boolean() })),
});
