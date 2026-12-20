import { describe, expect, it } from 'vitest';
import { dedupeBanksByBin } from '../src/domain/bank.js';

const bank = (bin: string, shortName: string) => ({ bin, shortName, name: shortName, logo: null, transferSupported: true });

describe('danh sách ngân hàng VietQR — trùng BIN', () => {
  it('mỗi BIN một bản ghi, giữ bản xuất hiện sau cùng (khớp cache cũ)', () => {
    const { banks, dropped } = dedupeBanksByBin([
      bank('970436', 'Vietcombank'),
      bank('971022', 'BaoKim'),
      bank('970415', 'VietinBank'),
      bank('971022', 'ViCasso'),
    ]);
    expect(banks.map((b) => b.bin)).toEqual(['970436', '971022', '970415']);
    expect(banks.find((b) => b.bin === '971022')?.shortName).toBe('ViCasso');
    expect(dropped.map((b) => b.shortName)).toEqual(['BaoKim']);
  });

  it('không có trùng thì giữ nguyên', () => {
    const items = [bank('970436', 'Vietcombank'), bank('970415', 'VietinBank')];
    expect(dedupeBanksByBin(items)).toEqual({ banks: items, dropped: [] });
  });
});
