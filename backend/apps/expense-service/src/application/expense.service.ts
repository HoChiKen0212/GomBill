import { Injectable } from '@nestjs/common';
import type {
  CreateExpenseRequest,
  DownloadUrlResponse,
  Expense,
  PaginationQuery,
  PreviewExpenseRequest,
  PreviewExpenseResponse,
  ReceiptUploadUrlResponse,
  UpdateExpenseRequest,
  UploadUrlRequest,
} from '@gombill/contracts';
import {
  AppError,
  assertVersion,
  GroupReplica,
  IdempotencyStore,
  Outbox,
  requireUploadedImage,
  StorageService,
  ulid,
  type AuthUser,
  type MembershipView,
} from '@gombill/platform';
import { Timestamp } from 'firebase-admin/firestore';
import {
  assertCanModify,
  assertReceiptPath,
  calculateSplits,
  toExpenseDto,
  toHistoryDto,
  type ExpenseDoc,
} from '../domain/expense.js';
import { ExpenseRepository } from '../infrastructure/expense.repository.js';

const EXT: Record<UploadUrlRequest['contentType'], string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/heic': 'heic' };

function assertWritable(m: MembershipView) {
  if (m.archived) throw new AppError('GROUP_ARCHIVED');
}

@Injectable()
export class ExpenseService {
  constructor(
    private readonly repo: ExpenseRepository,
    private readonly replica: GroupReplica,
    private readonly outbox: Outbox,
    private readonly idempotency: IdempotencyStore,
    private readonly storage: StorageService,
  ) {}

  async receiptUploadUrl(user: AuthUser, groupId: string, req: UploadUrlRequest): Promise<ReceiptUploadUrlResponse> {
    assertWritable(await this.replica.requireMember(groupId, user.uid));
    const receiptPath = `receipts/${groupId}/${ulid()}.${EXT[req.contentType]}`;
    const signed = await this.storage.uploadUrl(receiptPath, req.contentType);
    return { uploadUrl: signed.url, receiptPath, expiresAt: signed.expiresAt };
  }

  async receiptDownloadUrl(user: AuthUser, groupId: string, receiptId: string): Promise<DownloadUrlResponse> {
    await this.replica.requireMember(groupId, user.uid);
    const path = `receipts/${groupId}/${receiptId}`;
    assertReceiptPath(groupId, path);
    const signed = await this.storage.downloadUrl(path);
    return { downloadUrl: signed.url, expiresAt: signed.expiresAt };
  }

  async preview(user: AuthUser, groupId: string, body: PreviewExpenseRequest): Promise<PreviewExpenseResponse> {
    const m = await this.replica.requireMember(groupId, user.uid);
    return { splits: calculateSplits(m.directory, body).splits };
  }

  async create(user: AuthUser, groupId: string, body: CreateExpenseRequest, key: string | undefined) {
    assertReceiptPath(groupId, body.receiptPath);
    if (body.receiptPath) await requireUploadedImage(this.storage, body.receiptPath, 'receiptPath');
    return this.idempotency.run({ uid: user.uid, operation: `createExpense:${groupId}`, key }, body, async (tx) => {
      const m = await this.replica.requireMember(groupId, user.uid, tx);
      assertWritable(m);
      const { splits, participantIds } = calculateSplits(m.directory, body);
      const now = Timestamp.now();
      const expenseId = ulid();
      const doc: ExpenseDoc = {
        title: body.title,
        totalAmount: body.totalAmount,
        paidBy: body.paidBy,
        splitType: body.split.type,
        splitInput: body.split,
        splits,
        participantIds,
        receiptPath: body.receiptPath ?? null,
        note: body.note ?? null,
        expenseDate: Timestamp.fromDate(new Date(body.expenseDate)),
        status: 'ACTIVE',
        createdBy: m.memberId,
        updatedBy: m.memberId,
        version: 1,
        createdAt: now,
        updatedAt: now,
      };
      this.repo.write(tx, groupId, expenseId, doc, m.memberId, true);
      this.outbox.add(
        tx,
        'gombill.expense.created.v1',
        {
          groupId,
          expenseId,
          version: 1,
          title: doc.title,
          totalAmount: doc.totalAmount,
          paidBy: doc.paidBy,
          splits,
          createdBy: m.memberId,
          updatedBy: m.memberId,
        },
        { groupId, subject: `groups/${groupId}/expenses/${expenseId}` },
      );
      return { status: 201, body: toExpenseDto(groupId, expenseId, doc) };
    });
  }

  async update(
    user: AuthUser,
    groupId: string,
    expenseId: string,
    body: UpdateExpenseRequest,
    expectedVersion: number,
  ): Promise<Expense> {
    assertReceiptPath(groupId, body.receiptPath);
    // Chỉ kiểm tra ảnh mới; ảnh đã gắn từ trước giữ nguyên
    if (body.receiptPath && body.receiptPath !== (await this.repo.get(groupId, expenseId))?.receiptPath) {
      await requireUploadedImage(this.storage, body.receiptPath, 'receiptPath');
    }
    return this.repo.runTransaction(async (tx) => {
      const m = await this.replica.requireMember(groupId, user.uid, tx);
      const current = await this.repo.get(groupId, expenseId, tx);
      if (!current || current.status === 'DELETED') throw new AppError('NOT_FOUND', 'Không tìm thấy khoản chi');
      assertWritable(m);
      assertCanModify(current, m);
      assertVersion(current.version, expectedVersion);

      const { splits, participantIds } = calculateSplits(m.directory, body);
      const next: ExpenseDoc = {
        ...current,
        title: body.title,
        totalAmount: body.totalAmount,
        paidBy: body.paidBy,
        splitType: body.split.type,
        splitInput: body.split,
        splits,
        participantIds,
        receiptPath: body.receiptPath ?? null,
        note: body.note ?? null,
        expenseDate: Timestamp.fromDate(new Date(body.expenseDate)),
        updatedBy: m.memberId,
        version: current.version + 1,
        updatedAt: Timestamp.now(),
      };
      this.repo.write(tx, groupId, expenseId, next, m.memberId, false);
      this.outbox.add(
        tx,
        'gombill.expense.updated.v1',
        {
          groupId,
          expenseId,
          version: next.version,
          previousVersion: current.version,
          title: next.title,
          totalAmount: next.totalAmount,
          paidBy: next.paidBy,
          splits,
          createdBy: next.createdBy,
          updatedBy: m.memberId,
        },
        { groupId, subject: `groups/${groupId}/expenses/${expenseId}` },
      );
      return toExpenseDto(groupId, expenseId, next);
    });
  }

  async remove(user: AuthUser, groupId: string, expenseId: string, expectedVersion: number): Promise<void> {
    await this.repo.runTransaction(async (tx) => {
      const m = await this.replica.requireMember(groupId, user.uid, tx);
      const current = await this.repo.get(groupId, expenseId, tx);
      if (!current) throw new AppError('NOT_FOUND', 'Không tìm thấy khoản chi');
      if (current.status === 'DELETED') return;
      assertWritable(m);
      assertCanModify(current, m);
      assertVersion(current.version, expectedVersion);
      const next: ExpenseDoc = { ...current, status: 'DELETED', updatedBy: m.memberId, version: current.version + 1, updatedAt: Timestamp.now() };
      this.repo.write(tx, groupId, expenseId, next, m.memberId, false);
      this.outbox.add(
        tx,
        'gombill.expense.deleted.v1',
        { groupId, expenseId, version: next.version, title: next.title, deletedBy: m.memberId, participantIds: next.participantIds },
        { groupId, subject: `groups/${groupId}/expenses/${expenseId}` },
      );
    });
  }

  async history(user: AuthUser, groupId: string, expenseId: string, page: PaginationQuery) {
    await this.replica.requireMember(groupId, user.uid);
    const r = await this.repo.history(groupId, expenseId, page.limit, page.cursor);
    return { items: r.items.map((h) => toHistoryDto(groupId, expenseId, h)), nextCursor: r.nextCursor };
  }
}
