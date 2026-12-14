import { AppError, signCompact, verifyCompact } from '@gombill/platform';

/** Nội dung ký trong paymentToken (docs/03 mục 5) — server không cần lưu "ý định thanh toán". */
export interface PaymentIntent {
  g: string; // groupId
  f: string; // from memberId
  t: string; // to memberId
  a: number; // amount
  r: string; // paymentRef
  e: number; // expiresAt (ms)
}

export function signPaymentIntent(intent: PaymentIntent, secret: string): string {
  return signCompact(intent, secret);
}

export function verifyPaymentIntent(token: string, secret: string, groupId: string, now = Date.now()): PaymentIntent {
  const intent = verifyCompact<PaymentIntent>(token, secret);
  if (!intent || intent.g !== groupId || typeof intent.a !== 'number' || intent.e < now) {
    throw new AppError('PAYMENT_TOKEN_INVALID');
  }
  return intent;
}
