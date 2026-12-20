import { InviteCode } from '@gombill/contracts';
import { env } from '@/shared/config/env';

export const inviteCodeHint = 'Mã mời gồm đúng 6 ký tự, chỉ dùng chữ A–Z và số 0–9.';

export function parseInviteCode(input: unknown): string | undefined {
  if (typeof input !== 'string') return undefined;
  const value = input.trim();
  const prefix = env.publicAppUrl + '/join/';
  const code = value.startsWith(prefix) ? value.slice(prefix.length) : value;
  return InviteCode.safeParse(code).data;
}
