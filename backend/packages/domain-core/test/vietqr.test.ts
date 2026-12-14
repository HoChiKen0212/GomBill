import { describe, expect, it } from 'vitest';
import {
  buildTransferAddInfo,
  buildVietQrImageUrl,
  encodeCrockford,
  isCrockford,
  maskAccountNumber,
  sanitizeTransferText,
  stripVietnamese,
} from '../src/index.js';

describe('VietQR', () => {
  it('bỏ dấu tiếng Việt', () => {
    expect(stripVietnamese('Nguyễn Văn Đạt')).toBe('Nguyen Van Dat');
  });

  it('làm sạch nội dung chuyển khoản', () => {
    expect(sanitizeTransferText('ăn lẩu #1 — đà lạt!!')).toBe('AN LAU 1 DA LAT');
    expect(sanitizeTransferText('a'.repeat(40))).toHaveLength(25);
  });

  it('nội dung có tiền tố GOMBILL', () => {
    expect(buildTransferAddInfo('K7Q2M9XA')).toBe('GOMBILL K7Q2M9XA');
  });

  it('URL ảnh khớp ví dụ trong hợp đồng API', () => {
    expect(
      buildVietQrImageUrl({
        bankBin: '970422',
        accountNumber: '0123456789',
        accountName: 'Nguyễn Văn A',
        amount: 200_000,
        paymentRef: 'K7Q2M9XA',
      }),
    ).toBe(
      'https://img.vietqr.io/image/970422-0123456789-compact2.png?amount=200000&addInfo=GOMBILL%20K7Q2M9XA&accountName=NGUYEN%20VAN%20A',
    );
  });

  it('che số tài khoản', () => {
    expect(maskAccountNumber('0123456789')).toBe('******6789');
  });
});

describe('Crockford Base32', () => {
  it('mã hóa và kiểm tra', () => {
    const ref = encodeCrockford([0, 1, 2, 31, 30, 18, 20, 255], 8);
    expect(ref).toBe('012ZYJMZ');
    expect(isCrockford(ref, 8)).toBe(true);
    expect(isCrockford('ILOU0000', 8)).toBe(false);
  });
});
