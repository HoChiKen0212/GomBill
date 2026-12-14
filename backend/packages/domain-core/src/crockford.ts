/** Bảng chữ Crockford Base32 — không có I, L, O, U để người dùng đọc không nhầm. */
export const CROCKFORD_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/**
 * Đổi mảng byte ngẫu nhiên thành chuỗi Crockford Base32 độ dài `length`.
 * Nguồn ngẫu nhiên do bên gọi cấp (Node: crypto.randomBytes, app: expo-crypto) để thư viện không phụ thuộc nền tảng.
 */
export function encodeCrockford(bytes: ArrayLike<number>, length: number): string {
  if (bytes.length < length) throw new Error('NOT_ENOUGH_RANDOM_BYTES');
  let out = '';
  for (let i = 0; i < length; i++) out += CROCKFORD_ALPHABET[bytes[i]! & 31];
  return out;
}

export function isCrockford(value: string, length?: number): boolean {
  if (length !== undefined && value.length !== length) return false;
  return /^[0-9A-HJKMNP-TV-Z]+$/.test(value);
}
