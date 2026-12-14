import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { encodeCrockford } from '@gombill/domain-core';

/** ULID: 48 bit thời gian + 80 bit ngẫu nhiên, Crockford Base32, sắp xếp theo thời gian. */
export function ulid(now = Date.now()): string {
  let time = '';
  let t = now;
  for (let i = 0; i < 10; i++) {
    time = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'[t % 32] + time;
    t = Math.floor(t / 32);
  }
  return time + encodeCrockford(randomBytes(16), 16);
}

/** Chuỗi Crockford ngẫu nhiên — paymentRef (8 ký tự), mã mời (6 ký tự). */
export function randomCode(length: number): string {
  return encodeCrockford(randomBytes(length), length);
}

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

export function sha256(input: string): string {
  return createHash('sha256').update(input).digest('hex');
}

export function hmacSign(payload: string, secret: string): string {
  return createHmac('sha256', secret).update(payload).digest('base64url');
}

export function hmacVerify(payload: string, signature: string, secret: string): boolean {
  const expected = Buffer.from(hmacSign(payload, secret));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

/** Token gọn dạng `base64url(json).signature` — dùng cho paymentToken. */
export function signCompact(data: object, secret: string): string {
  const payload = Buffer.from(JSON.stringify(data)).toString('base64url');
  return `${payload}.${hmacSign(payload, secret)}`;
}

export function verifyCompact<T>(token: string, secret: string): T | null {
  const [payload, sig] = token.split('.');
  if (!payload || !sig || !hmacVerify(payload, sig, secret)) return null;
  try {
    return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as T;
  } catch {
    return null;
  }
}
