import { Inject, Injectable } from '@nestjs/common';
import { FIRESTORE } from '@gombill/platform';
import type { Firestore, Transaction } from 'firebase-admin/firestore';
import type { UserDoc } from '../domain/user.js';

@Injectable()
export class UserRepository {
  constructor(@Inject(FIRESTORE) private readonly db: Firestore) {}

  ref(uid: string) {
    return this.db.collection('users').doc(uid);
  }

  async get(uid: string, tx?: Transaction): Promise<UserDoc | null> {
    const snap = tx ? await tx.get(this.ref(uid)) : await this.ref(uid).get();
    return snap.exists ? (snap.data() as UserDoc) : null;
  }

  create(tx: Transaction, user: UserDoc): void {
    tx.create(this.ref(user.uid), user);
  }

  save(tx: Transaction, user: UserDoc): void {
    tx.set(this.ref(user.uid), user);
  }

  runTransaction<T>(fn: (tx: Transaction) => Promise<T>): Promise<T> {
    return this.db.runTransaction(fn);
  }
}
