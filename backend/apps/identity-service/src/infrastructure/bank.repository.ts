import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Bank } from '@gombill/contracts';
import { FIRESTORE, optionalEnv } from '@gombill/platform';
import { Timestamp, type Firestore } from 'firebase-admin/firestore';

interface VietQrBank {
  bin: string;
  shortName?: string;
  short_name?: string;
  name: string;
  logo?: string;
  transferSupported?: number;
}

/** Cache danh sách ngân hàng `banks/{bin}` + `meta/banks.refreshedAt`, làm mới từ api.vietqr.io. */
@Injectable()
export class BankRepository {
  private readonly logger = new Logger(BankRepository.name);
  private readonly sourceUrl = optionalEnv('VIETQR_BANKS_URL', 'https://api.vietqr.io/v2/banks')!;

  constructor(@Inject(FIRESTORE) private readonly db: Firestore) {}

  async readCache(): Promise<{ items: Bank[]; refreshedAt: Timestamp | null }> {
    const [meta, banks] = await Promise.all([this.db.doc('meta/banks').get(), this.db.collection('banks').get()]);
    return {
      items: banks.docs.map((d) => d.data() as Bank).sort((a, b) => a.shortName.localeCompare(b.shortName)),
      refreshedAt: (meta.data()?.refreshedAt as Timestamp | undefined) ?? null,
    };
  }

  async find(bin: string): Promise<Bank | null> {
    const snap = await this.db.collection('banks').doc(bin).get();
    return snap.exists ? (snap.data() as Bank) : null;
  }

  async fetchFromVietQr(): Promise<Bank[]> {
    const res = await fetch(this.sourceUrl, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error(`VietQR banks HTTP ${res.status}`);
    const json = (await res.json()) as { code?: string; data?: VietQrBank[] };
    if (!Array.isArray(json.data)) throw new Error('VietQR banks: thiếu data');
    return json.data
      .filter((b) => /^\d{6}$/.test(b.bin))
      .map((b) => ({
        bin: b.bin,
        shortName: b.shortName ?? b.short_name ?? b.name,
        name: b.name,
        logo: b.logo ?? null,
        transferSupported: b.transferSupported === 1,
      }));
  }

  async replaceCache(items: Bank[]): Promise<Timestamp> {
    const refreshedAt = Timestamp.now();
    // Firestore giới hạn 500 thao tác/batch
    for (let i = 0; i < items.length; i += 400) {
      const batch = this.db.batch();
      for (const b of items.slice(i, i + 400)) batch.set(this.db.collection('banks').doc(b.bin), b);
      await batch.commit();
    }
    await this.db.doc('meta/banks').set({ refreshedAt, count: items.length });
    this.logger.log(`Đã làm mới ${items.length} ngân hàng từ VietQR`);
    return refreshedAt;
  }
}
