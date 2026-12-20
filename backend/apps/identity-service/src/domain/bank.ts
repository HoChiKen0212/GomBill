import type { Bank } from '@gombill/contracts';

/**
 * VietQR có thể trả nhiều ngân hàng cùng BIN (vd 971022: BaoKim và ViCasso, 12/2026), trong khi BE
 * lưu và tra cứu theo BIN (`banks/{bin}`). Giữ một bản ghi mỗi BIN: bản xuất hiện **sau cùng**, khớp
 * với cache trước đây (ghi lần lượt nên bản sau ghi đè bản trước) để hồ sơ đã lưu không đổi tên.
 * Trả về danh sách đã lọc và các bản bị bỏ (để ghi log).
 */
export function dedupeBanksByBin(items: Bank[]): { banks: Bank[]; dropped: Bank[] } {
  const byBin = new Map<string, Bank>();
  const dropped: Bank[] = [];
  for (const b of items) {
    const prev = byBin.get(b.bin);
    if (prev) dropped.push(prev);
    byBin.set(b.bin, b);
  }
  return { banks: [...byBin.values()], dropped };
}
