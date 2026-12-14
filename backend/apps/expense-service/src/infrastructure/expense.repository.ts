import { Inject, Injectable } from '@nestjs/common';
import { FIRESTORE } from '@gombill/platform';
import type { Firestore, Transaction } from 'firebase-admin/firestore';
import type { ExpenseDoc, ExpenseHistoryDoc } from '../domain/expense.js';

@Injectable()
export class ExpenseRepository {
  constructor(@Inject(FIRESTORE) private readonly db: Firestore) {}

  expenseRef(groupId: string, expenseId: string) {
    return this.db.collection('groups').doc(groupId).collection('expenses').doc(expenseId);
  }

  historyRef(groupId: string, expenseId: string, version: number) {
    return this.expenseRef(groupId, expenseId).collection('history').doc(String(version));
  }

  runTransaction<T>(fn: (tx: Transaction) => Promise<T>): Promise<T> {
    return this.db.runTransaction(fn);
  }

  async get(groupId: string, expenseId: string, tx?: Transaction): Promise<ExpenseDoc | null> {
    const ref = this.expenseRef(groupId, expenseId);
    const snap = tx ? await tx.get(ref) : await ref.get();
    return snap.exists ? (snap.data() as ExpenseDoc) : null;
  }

  /** Ghi bản mới của khoản chi kèm một dòng lịch sử. */
  write(tx: Transaction, groupId: string, expenseId: string, doc: ExpenseDoc, changedBy: string, isNew: boolean): void {
    const ref = this.expenseRef(groupId, expenseId);
    if (isNew) tx.create(ref, doc);
    else tx.set(ref, doc);
    const history: ExpenseHistoryDoc = { version: doc.version, snapshot: doc, changedBy, changedAt: doc.updatedAt };
    tx.create(this.historyRef(groupId, expenseId, doc.version), history);
  }

  async history(groupId: string, expenseId: string, limit: number, cursor?: string) {
    let q = this.expenseRef(groupId, expenseId).collection('history').orderBy('version', 'desc').limit(limit + 1);
    if (cursor) q = q.startAfter(Number(cursor));
    const snap = await q.get();
    const docs = snap.docs.map((d) => d.data() as ExpenseHistoryDoc);
    const hasMore = docs.length > limit;
    const items = docs.slice(0, limit);
    return { items, nextCursor: hasMore ? String(items.at(-1)!.version) : null };
  }
}
