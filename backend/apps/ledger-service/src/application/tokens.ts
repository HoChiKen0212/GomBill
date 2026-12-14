import { optionalEnv, type ServiceConfig } from '@gombill/platform';

/** DI token: khóa HMAC ký paymentToken (Secret Manager ở dev/prod). */
export const PAYMENT_TOKEN_SECRET = Symbol('PAYMENT_TOKEN_SECRET');

export function paymentTokenSecret(config: ServiceConfig): string {
  const secret = optionalEnv('PAYMENT_TOKEN_SECRET');
  if (secret) return secret;
  if (config.env === 'local') return 'local-dev-only-secret';
  throw new Error('Thiếu PAYMENT_TOKEN_SECRET');
}
