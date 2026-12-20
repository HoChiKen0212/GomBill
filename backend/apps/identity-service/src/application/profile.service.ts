import { Injectable, Logger } from '@nestjs/common';
import type {
  AvatarUploadUrlResponse,
  BootstrapMeRequest,
  DownloadUrlResponse,
  Me,
  PaymentAccount,
  PaymentAccountInput,
  UpdateMeRequest,
  UploadUrlRequest,
} from '@gombill/contracts';
import { AppError, firebaseAuth, Outbox, requireUploadedImage, StorageService, ulid, type AuthUser } from '@gombill/platform';
import { Timestamp, type Transaction } from 'firebase-admin/firestore';
import {
  DELETED_USER_NAME,
  defaultFullName,
  isOwnAvatarPath,
  normalizeAccountName,
  toMeDto,
  toPaymentAccountDto,
  type UserDoc,
} from '../domain/user.js';
import { UserRepository } from '../infrastructure/user.repository.js';
import { BanksService } from './banks.service.js';

const EXT: Record<UploadUrlRequest['contentType'], string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/heic': 'heic',
};

@Injectable()
export class ProfileService {
  private readonly logger = new Logger(ProfileService.name);

  constructor(
    private readonly users: UserRepository,
    private readonly banks: BanksService,
    private readonly outbox: Outbox,
    private readonly storage: StorageService,
  ) {}

  /** POST /v1/me:bootstrap — idempotent theo uid. */
  async bootstrap(user: AuthUser, body: BootstrapMeRequest): Promise<Me> {
    return this.users.runTransaction(async (tx) => {
      const existing = await this.users.get(user.uid, tx);
      if (existing) return toMeDto(existing);
      const now = Timestamp.now();
      const doc: UserDoc = {
        uid: user.uid,
        fullName: defaultFullName({ fullName: body.fullName, tokenName: user.name, email: user.email }),
        email: user.email,
        phone: null,
        avatarPath: null,
        paymentAccount: null,
        status: 'ACTIVE',
        version: 1,
        createdAt: now,
        updatedAt: now,
      };
      this.users.create(tx, doc);
      this.outbox.add(tx, 'gombill.user.registered.v1', { uid: doc.uid, fullName: doc.fullName });
      return toMeDto(doc);
    });
  }

  async getMe(uid: string): Promise<Me> {
    return toMeDto(await this.requireActive(uid));
  }

  async updateMe(uid: string, patch: UpdateMeRequest): Promise<Me> {
    if (patch.avatarPath && !isOwnAvatarPath(uid, patch.avatarPath)) {
      throw new AppError('VALIDATION_FAILED', 'avatarPath không hợp lệ', { errors: [{ field: 'avatarPath', message: 'invalid' }] });
    }
    if (patch.avatarPath && patch.avatarPath !== (await this.requireActive(uid)).avatarPath) {
      await requireUploadedImage(this.storage, patch.avatarPath, 'avatarPath');
    }
    return this.users.runTransaction(async (tx) => {
      const user = await this.requireActive(uid, tx);
      const next: UserDoc = {
        ...user,
        ...(patch.fullName !== undefined ? { fullName: patch.fullName } : {}),
        ...(patch.phone !== undefined ? { phone: patch.phone } : {}),
        ...(patch.avatarPath !== undefined ? { avatarPath: patch.avatarPath } : {}),
        version: user.version + 1,
        updatedAt: Timestamp.now(),
      };
      this.users.save(tx, next);
      if (next.fullName !== user.fullName || next.avatarPath !== user.avatarPath) {
        this.outbox.add(tx, 'gombill.user.profile_updated.v1', {
          uid,
          fullName: next.fullName,
          avatarPath: next.avatarPath,
        });
      }
      return toMeDto(next);
    });
  }

  /** PUT /v1/me/payment-account — kiểm tra bankBin có trong danh sách VietQR. */
  async putPaymentAccount(uid: string, input: PaymentAccountInput): Promise<PaymentAccount> {
    const bank = await this.banks.require(input.bankBin);
    return this.users.runTransaction(async (tx) => {
      const user = await this.requireActive(uid, tx);
      const paymentAccount = {
        bankBin: bank.bin,
        bankShortName: bank.shortName,
        accountNumber: input.accountNumber,
        accountName: normalizeAccountName(input.accountName),
        updatedAt: Timestamp.now(),
      };
      this.users.save(tx, { ...user, paymentAccount, version: user.version + 1, updatedAt: paymentAccount.updatedAt });
      this.outbox.add(tx, 'gombill.user.payment_account_updated.v1', {
        uid,
        bankBin: paymentAccount.bankBin,
        bankShortName: paymentAccount.bankShortName,
        accountNumber: paymentAccount.accountNumber,
        accountName: paymentAccount.accountName,
      });
      return toPaymentAccountDto(paymentAccount);
    });
  }

  async deletePaymentAccount(uid: string): Promise<void> {
    await this.users.runTransaction(async (tx) => {
      const user = await this.requireActive(uid, tx);
      if (!user.paymentAccount) return;
      this.users.save(tx, { ...user, paymentAccount: null, version: user.version + 1, updatedAt: Timestamp.now() });
      this.emitPaymentAccountRemoved(tx, uid);
    });
  }

  async avatarDownloadUrl(uid: string): Promise<DownloadUrlResponse> {
    const { avatarPath } = await this.requireActive(uid);
    if (!avatarPath || !isOwnAvatarPath(uid, avatarPath)) {
      throw new AppError('NOT_FOUND', 'Không tìm thấy ảnh đại diện');
    }
    const signed = await this.storage.downloadUrl(avatarPath);
    return { downloadUrl: signed.url, expiresAt: signed.expiresAt };
  }

  async avatarUploadUrl(uid: string, req: UploadUrlRequest): Promise<AvatarUploadUrlResponse> {
    const avatarPath = `avatars/${uid}/${ulid()}.${EXT[req.contentType]}`;
    const signed = await this.storage.uploadUrl(avatarPath, req.contentType);
    return { uploadUrl: signed.url, avatarPath, expiresAt: signed.expiresAt };
  }

  /** DELETE /v1/me — ẩn danh hóa hồ sơ (giữ uid để lịch sử nhóm không gãy), rồi xóa tài khoản Firebase Auth. */
  async deleteMe(uid: string): Promise<void> {
    await this.users.runTransaction(async (tx) => {
      const user = await this.users.get(uid, tx);
      if (!user || user.status === 'DELETED') return;
      this.users.save(tx, {
        ...user,
        fullName: DELETED_USER_NAME,
        email: null,
        phone: null,
        avatarPath: null,
        paymentAccount: null,
        status: 'DELETED',
        version: user.version + 1,
        updatedAt: Timestamp.now(),
      });
      if (user.paymentAccount) this.emitPaymentAccountRemoved(tx, uid);
      this.outbox.add(tx, 'gombill.user.deleted.v1', { uid });
    });
    try {
      await firebaseAuth().deleteUser(uid);
    } catch (e) {
      this.logger.warn(`Không xóa được Firebase Auth user ${uid}: ${(e as Error).message}`);
    }
  }

  private emitPaymentAccountRemoved(tx: Transaction, uid: string) {
    this.outbox.add(tx, 'gombill.user.payment_account_updated.v1', {
      uid,
      bankBin: null,
      bankShortName: null,
      accountNumber: null,
      accountName: null,
    });
  }

  private async requireActive(uid: string, tx?: Transaction): Promise<UserDoc> {
    const user = await this.users.get(uid, tx);
    if (!user || user.status !== 'ACTIVE') {
      throw new AppError('NOT_FOUND', 'Chưa có hồ sơ — gọi POST /v1/me:bootstrap trước');
    }
    return user;
  }
}
