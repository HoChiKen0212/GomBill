import { Inject, Injectable } from '@nestjs/common';
import type {
  CreateSettlementRequest,
  DownloadUrlResponse,
  PaginationQuery,
  PaymentQrQuery,
  PaymentQrResponse,
  ProofUploadUrlResponse,
  RecordSettlementRequest,
  Settlement,
  SettlementStatus,
  UploadUrlRequest,
} from '@gombill/contracts';
import { buildTransferAddInfo, buildVietQrImageUrl, maskAccountNumber } from '@gombill/domain-core';
import {
  AppError,
  DAY_MS,
  GroupReplica,
  IdempotencyStore,
  Outbox,
  randomCode,
  StorageService,
  ulid,
  type AuthUser,
  type MembershipView,
} from '@gombill/platform';
import { Timestamp, type Transaction } from 'firebase-admin/firestore';
import {
  applySettlement,
  assertCanViewProof,
  assertNoPendingForPair,
  assertProofPath,
  assertWithinSuggestion,
  recompute,
  recordOutcome,
  toSettlementDto,
  type SettlementDoc,
  type SettlementTransition,
} from '../domain/ledger.js';
import { signPaymentIntent, verifyPaymentIntent } from '../domain/payment-token.js';
import { LedgerRepository } from '../infrastructure/ledger.repository.js';
import { BalanceWriter } from './balance-writer.js';
import { PAYMENT_TOKEN_SECRET } from './tokens.js';

const QR_TTL_MS = DAY_MS;
const EXT: Record<UploadUrlRequest['contentType'], string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/heic': 'heic' };

@Injectable()
export class SettlementService {
  constructor(
    private readonly repo: LedgerRepository,
    private readonly replica: GroupReplica,
    private readonly writer: BalanceWriter,
    private readonly outbox: Outbox,
    private readonly idempotency: IdempotencyStore,
    private readonly storage: StorageService,
    @Inject(PAYMENT_TOKEN_SECRET) private readonly secret: string,
  ) {}

  private assertWritable(m: MembershipView) {
    if (m.archived) throw new AppError('GROUP_ARCHIVED');
  }

  /** GET payment-qr — BR-11, BR-13b; chủ nợ là khách hoặc chưa có ngân hàng → PAYEE_NO_BANK_ACCOUNT. */
  async paymentQr(user: AuthUser, groupId: string, q: PaymentQrQuery): Promise<PaymentQrResponse> {
    const m = await this.replica.requireMember(groupId, user.uid);
    this.assertWritable(m);
    const payee = m.directory.members[q.to];
    if (!payee || payee.status === 'REMOVED' || q.to === m.memberId) throw new AppError('NOT_FOUND', 'Không tìm thấy người nhận');

    const balances = await this.repo.getBalances(groupId);
    assertNoPendingForPair(balances, m.memberId, q.to);
    assertWithinSuggestion(balances, m.memberId, q.to, q.amount);

    const profile = payee.userId ? await this.repo.getProfile(payee.userId) : null;
    if (!profile) throw new AppError('PAYEE_NO_BANK_ACCOUNT');

    const paymentRef = randomCode(8);
    const expiresAt = Date.now() + QR_TTL_MS;
    return {
      paymentRef,
      paymentToken: signPaymentIntent({ g: groupId, f: m.memberId, t: q.to, a: q.amount, r: paymentRef, e: expiresAt }, this.secret),
      toMemberId: q.to,
      amount: q.amount,
      bankShortName: profile.bankShortName,
      accountNumberMasked: maskAccountNumber(profile.accountNumber),
      accountName: profile.accountName,
      addInfo: buildTransferAddInfo(paymentRef),
      qrImageUrl: buildVietQrImageUrl({ ...profile, amount: q.amount, paymentRef }),
      expiresAt: new Date(expiresAt).toISOString(),
    };
  }

  /** POST settlements — "Tôi đã chuyển khoản" → PENDING. Gọi lại cùng token → 200 cùng bản ghi. */
  async create(user: AuthUser, groupId: string, body: CreateSettlementRequest): Promise<{ status: number; body: Settlement }> {
    const intent = verifyPaymentIntent(body.paymentToken, this.secret, groupId);
    const proofPath = await this.requireUploadedProof(groupId, body.proofPath);
    return this.repo.runTransaction(async (tx) => {
      const m = await this.replica.requireMember(groupId, user.uid, tx);
      if (m.memberId !== intent.f) throw new AppError('FORBIDDEN', 'Mã thanh toán không phải của bạn');
      const existing = await this.repo.getSettlement(groupId, intent.r, tx);
      const before = await this.repo.getBalances(groupId, tx);
      if (existing) return { status: 200, body: toSettlementDto(groupId, intent.r, existing) };
      this.assertWritable(m);
      assertNoPendingForPair(before, intent.f, intent.t);
      assertWithinSuggestion(before, intent.f, intent.t, intent.a);

      const now = Timestamp.now();
      const doc: SettlementDoc = {
        fromMemberId: intent.f,
        toMemberId: intent.t,
        amount: intent.a,
        method: 'VIETQR',
        status: 'PENDING',
        createdByUid: user.uid,
        recordedByUid: null,
        rejectReason: null,
        note: null,
        proofPath,
        statusHistory: [{ status: 'PENDING', at: now, byUid: user.uid }],
        version: 1,
        createdAt: now,
        updatedAt: now,
      };
      tx.create(this.repo.settlementRef(groupId, intent.r), doc);
      this.applyAndCommit(tx, groupId, before, intent.r, doc, 'REQUESTED', now);
      this.outbox.add(
        tx,
        'gombill.settlement.requested.v1',
        { groupId, settlementId: intent.r, from: doc.fromMemberId, to: doc.toMemberId, amount: doc.amount, method: 'VIETQR' },
        { groupId },
      );
      return { status: 201, body: toSettlementDto(groupId, intent.r, doc) };
    });
  }

  /**
   * POST settlements:record — BR-12, ghi nhận tiền mặt (lưu người ghi nhận):
   * Admin / chủ nợ tự ghi / người nợ ghi cho khách → CONFIRMED ngay;
   * người nợ ghi cho chủ nợ là User (vd chủ nợ chưa có ngân hàng) → PENDING, chủ nợ xác nhận như BR-13.
   */
  async record(user: AuthUser, groupId: string, body: RecordSettlementRequest, key: string | undefined) {
    const proofPath = await this.requireUploadedProof(groupId, body.proofPath);
    return this.idempotency.run({ uid: user.uid, operation: `recordSettlement:${groupId}`, key }, body, async (tx) => {
      const m = await this.replica.requireMember(groupId, user.uid, tx);
      const before = await this.repo.getBalances(groupId, tx);
      this.assertWritable(m);
      const from = m.directory.members[body.fromMemberId];
      const to = m.directory.members[body.toMemberId];
      if (!from || !to || body.fromMemberId === body.toMemberId) throw new AppError('VALIDATION_FAILED', 'Cặp thành viên không hợp lệ');

      const isUser = (x: typeof from) => x.status === 'ACTIVE' && !!x.userId;
      const status = recordOutcome(
        { memberId: m.memberId, isAdmin: m.isAdmin },
        { memberId: body.fromMemberId, isUser: isUser(from) },
        { memberId: body.toMemberId, isUser: isUser(to) },
      );
      if (status === 'PENDING') assertNoPendingForPair(before, body.fromMemberId, body.toMemberId);
      assertWithinSuggestion(before, body.fromMemberId, body.toMemberId, body.amount);

      const now = Timestamp.now();
      const settlementId = randomCode(8);
      const doc: SettlementDoc = {
        fromMemberId: body.fromMemberId,
        toMemberId: body.toMemberId,
        amount: body.amount,
        method: 'CASH',
        status,
        createdByUid: user.uid,
        recordedByUid: user.uid,
        rejectReason: null,
        note: body.note ?? null,
        proofPath,
        statusHistory: [{ status, at: now, byUid: user.uid }],
        version: 1,
        createdAt: now,
        updatedAt: now,
      };
      tx.create(this.repo.settlementRef(groupId, settlementId), doc);
      const base = { groupId, settlementId, from: doc.fromMemberId, to: doc.toMemberId, amount: doc.amount, method: 'CASH' as const };
      if (status === 'PENDING') {
        // Như create(): vào balances.pending, gợi ý tính trên provisional (BR-09); báo chủ nợ xác nhận
        this.applyAndCommit(tx, groupId, before, settlementId, doc, 'REQUESTED', now);
        this.outbox.add(tx, 'gombill.settlement.requested.v1', base, { groupId });
      } else {
        this.applyAndCommit(tx, groupId, before, settlementId, doc, 'RECORDED', now);
        this.outbox.add(tx, 'gombill.settlement.confirmed.v1', { ...base, recordedBy: user.uid }, { groupId });
      }
      return { status: 201, body: toSettlementDto(groupId, settlementId, doc) };
    });
  }

  /** POST settlement-proofs:upload-url — signed URL để người nợ tải ảnh chụp màn hình chuyển khoản. */
  async proofUploadUrl(user: AuthUser, groupId: string, req: UploadUrlRequest): Promise<ProofUploadUrlResponse> {
    const m = await this.replica.requireMember(groupId, user.uid);
    this.assertWritable(m);
    const proofPath = `proofs/${groupId}/${ulid()}.${EXT[req.contentType]}`;
    const signed = await this.storage.uploadUrl(proofPath, req.contentType);
    return { uploadUrl: signed.url, proofPath, expiresAt: signed.expiresAt };
  }

  /** GET settlements/{id}/proof:download-url — chỉ người nợ, chủ nợ, Admin. */
  async proofDownloadUrl(user: AuthUser, groupId: string, settlementId: string): Promise<DownloadUrlResponse> {
    const m = await this.replica.requireMember(groupId, user.uid);
    const s = await this.repo.getSettlement(groupId, settlementId);
    if (!s) throw new AppError('NOT_FOUND', 'Không tìm thấy khoản thanh toán');
    assertCanViewProof({ memberId: m.memberId, isAdmin: m.isAdmin }, s);
    if (!s.proofPath) throw new AppError('NOT_FOUND', 'Khoản thanh toán này không kèm ảnh chuyển khoản');
    const signed = await this.storage.downloadUrl(s.proofPath);
    return { downloadUrl: signed.url, expiresAt: signed.expiresAt };
  }

  /** Đường dẫn hợp lệ và ảnh đã thực sự được tải lên (tránh lưu đường dẫn trỏ vào khoảng trống). */
  private async requireUploadedProof(groupId: string, proofPath: string | null | undefined): Promise<string | null> {
    if (!proofPath) return null;
    assertProofPath(groupId, proofPath);
    if (!(await this.storage.exists(proofPath))) {
      throw new AppError('VALIDATION_FAILED', 'Chưa tải ảnh chuyển khoản lên', { errors: [{ field: 'proofPath', message: 'not_uploaded' }] });
    }
    return proofPath;
  }

  confirm(user: AuthUser, groupId: string, settlementId: string): Promise<Settlement> {
    return this.transition(user, groupId, settlementId, 'CONFIRMED');
  }

  reject(user: AuthUser, groupId: string, settlementId: string, reason: string): Promise<Settlement> {
    return this.transition(user, groupId, settlementId, 'REJECTED', reason);
  }

  cancel(user: AuthUser, groupId: string, settlementId: string): Promise<Settlement> {
    return this.transition(user, groupId, settlementId, 'CANCELLED');
  }

  /** BR-13: chỉ chủ nợ xác nhận/từ chối; chỉ người nợ hủy; chỉ khi còn PENDING. Gọi lại cùng trạng thái → idempotent. */
  private async transition(
    user: AuthUser,
    groupId: string,
    settlementId: string,
    target: Exclude<SettlementStatus, 'PENDING'>,
    reason?: string,
  ): Promise<Settlement> {
    return this.repo.runTransaction(async (tx) => {
      const m = await this.replica.requireMember(groupId, user.uid, tx);
      const s = await this.repo.getSettlement(groupId, settlementId, tx);
      const before = await this.repo.getBalances(groupId, tx);
      if (!s) throw new AppError('NOT_FOUND', 'Không tìm thấy khoản thanh toán');

      const actor = target === 'CANCELLED' ? s.fromMemberId : s.toMemberId;
      if (m.memberId !== actor) {
        throw new AppError('FORBIDDEN', target === 'CANCELLED' ? 'Chỉ người nợ được hủy' : 'Chỉ người nhận tiền được xác nhận');
      }
      if (s.status === target) return toSettlementDto(groupId, settlementId, s);
      if (s.status !== 'PENDING') throw new AppError('INVALID_STATE', `Khoản thanh toán đang ở trạng thái ${s.status}`);

      const now = Timestamp.now();
      const next: SettlementDoc = {
        ...s,
        status: target,
        rejectReason: target === 'REJECTED' ? (reason ?? null) : s.rejectReason,
        statusHistory: [...s.statusHistory, { status: target, at: now, byUid: user.uid }],
        version: s.version + 1,
        updatedAt: now,
      };
      tx.set(this.repo.settlementRef(groupId, settlementId), next);
      this.applyAndCommit(tx, groupId, before, settlementId, s, target === 'CONFIRMED' ? 'CONFIRMED_FROM_PENDING' : 'REVOKED', now);

      const base = { groupId, settlementId, from: s.fromMemberId, to: s.toMemberId, amount: s.amount };
      if (target === 'CONFIRMED') {
        this.outbox.add(tx, 'gombill.settlement.confirmed.v1', { ...base, method: s.method, recordedBy: null }, { groupId });
      } else if (target === 'REJECTED') {
        this.outbox.add(tx, 'gombill.settlement.rejected.v1', { ...base, reason: reason ?? '' }, { groupId });
      } else {
        this.outbox.add(tx, 'gombill.settlement.cancelled.v1', base, { groupId });
      }
      return toSettlementDto(groupId, settlementId, next);
    });
  }

  private applyAndCommit(
    tx: Transaction,
    groupId: string,
    before: Awaited<ReturnType<LedgerRepository['getBalances']>>,
    settlementId: string,
    s: SettlementDoc,
    transition: SettlementTransition,
    now: Timestamp,
  ) {
    const after = recompute(applySettlement(before, { settlementId, ...s }, transition), now);
    this.writer.commit(tx, groupId, before, after);
  }

  async list(user: AuthUser, groupId: string, page: PaginationQuery) {
    await this.replica.requireMember(groupId, user.uid);
    const r = await this.repo.listSettlements(groupId, page.limit, page.cursor);
    return { items: r.items.map((i) => toSettlementDto(groupId, i.id, i.data)), nextCursor: r.nextCursor };
  }
}
