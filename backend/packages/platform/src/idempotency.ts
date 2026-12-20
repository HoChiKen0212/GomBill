import { Inject, Injectable } from '@nestjs/common';
import { Timestamp, type Firestore, type Transaction } from 'firebase-admin/firestore';
import { AppError } from './errors.js';
import { sha256 } from './ids.js';
import { DAY_MS } from './time.js';
import { FIRESTORE } from './tokens.js';

export interface IdempotentResult<T> {
  status: number;
  body: T;
  replayed: boolean;
}

/** docs/03: cùng key + body trong 24h → kết quả cũ, khác body → 409; lưu cùng transaction, TTL trên `expireAt`. */
@Injectable()
export class IdempotencyStore {
  constructor(@Inject(FIRESTORE) private readonly db: Firestore) {}

  async run<T>(
    scope: { uid: string; operation: string; key: string | undefined },
    requestBody: unknown,
    fn: (tx: Transaction) => Promise<{ status: number; body: T }>,
  ): Promise<IdempotentResult<T>> {
    if (!scope.key) {
      const r = await this.db.runTransaction((tx) => fn(tx));
      return { ...r, replayed: false };
    }
    const ref = this.db.collection('idempotencyKeys').doc(sha256(`${scope.uid}:${scope.operation}:${scope.key}`));
    const requestHash = sha256(JSON.stringify(requestBody ?? null));

    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (snap.exists) {
        const saved = snap.data() as { requestHash: string; status: number; body: string; expireAt: Timestamp };
        if (saved.expireAt.toMillis() > Date.now()) {
          if (saved.requestHash !== requestHash) throw new AppError('IDEMPOTENCY_CONFLICT');
          return { status: saved.status, body: JSON.parse(saved.body) as T, replayed: true };
        }
      }
      const result = await fn(tx);
      tx.set(ref, {
        requestHash,
        status: result.status,
        body: JSON.stringify(result.body ?? null),
        createdAt: Timestamp.now(),
        expireAt: Timestamp.fromMillis(Date.now() + DAY_MS),
      });
      return { ...result, replayed: false };
    });
  }
}
