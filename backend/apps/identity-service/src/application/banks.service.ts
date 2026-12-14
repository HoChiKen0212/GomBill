import { Injectable, Logger } from '@nestjs/common';
import type { Bank, BankList } from '@gombill/contracts';
import { AppError, DAY_MS, iso } from '@gombill/platform';
import { BankRepository } from '../infrastructure/bank.repository.js';

/** GET /v1/banks — cache 24h từ api.vietqr.io/v2/banks; VietQR lỗi thì dùng tạm cache cũ. */
@Injectable()
export class BanksService {
  private readonly logger = new Logger(BanksService.name);

  constructor(private readonly banks: BankRepository) {}

  async list(): Promise<BankList> {
    const cache = await this.banks.readCache();
    const fresh = cache.refreshedAt && Date.now() - cache.refreshedAt.toMillis() < DAY_MS && cache.items.length > 0;
    if (fresh) return { items: cache.items, refreshedAt: iso(cache.refreshedAt) };

    try {
      const items = await this.banks.fetchFromVietQr();
      const refreshedAt = await this.banks.replaceCache(items);
      return { items: [...items].sort((a, b) => a.shortName.localeCompare(b.shortName)), refreshedAt: iso(refreshedAt) };
    } catch (e) {
      this.logger.warn(`Không làm mới được danh sách ngân hàng: ${(e as Error).message}`);
      if (cache.items.length > 0) return { items: cache.items, refreshedAt: iso(cache.refreshedAt) };
      throw new AppError('INTERNAL', 'Chưa tải được danh sách ngân hàng');
    }
  }

  /** Ngân hàng theo BIN; cache trống thì nạp trước. */
  async require(bin: string): Promise<Bank> {
    let bank = await this.banks.find(bin);
    if (!bank) {
      await this.list();
      bank = await this.banks.find(bin);
    }
    if (!bank) {
      throw new AppError('VALIDATION_FAILED', 'Ngân hàng không có trong danh sách VietQR', {
        errors: [{ field: 'bankBin', message: 'unknown' }],
      });
    }
    return bank;
  }
}
