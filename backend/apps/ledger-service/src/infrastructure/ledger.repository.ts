import { Inject, Injectable } from '@nestjs/common';
import { FIRESTORE } from '@gombill/platform';
import type { Firestore, Transaction } from 'firebase-admin/firestore';
import { emptyBalances, type BalancesDoc, type ExpenseSnapshotDoc, type SettlementDoc } from '../domain/ledger.js';

/** paymentProfiles/{uid} — bản sao tài khoản ngân hàng từ identity (client KHÔNG đọc được). */
export interface PaymentProfileDoc {
  bankBin: string;
  bankShortName: string;
  accountNumber: string;
  accountName: string;
}

@Injectable()
export class LedgerRepository {
  constructor(@Inject(FIRESTORE) readonly db: Firestore) {}

  balancesRef(groupId: string) {
    return this.db.collection('balances').doc(groupId);
  }
  snapshotRef(groupId: string, expenseId: string) {
    return this.db.collection('expenseSnapshots').doc(`${groupId}_${expenseId}`);
  }
  settlementsCol(groupId: string) {
    return this.db.collection('groups').doc(groupId).collection('settlements');
  }
  settlementRef(groupId: string, settlementId: string) {
    return this.settlementsCol(groupId).doc(settlementId);
  }
  profileRef(uid: string) {
    return this.db.collection('paymentProfiles').doc(uid);
  }

  runTransaction<T>(fn: (tx: Transaction) => Promise<T>): Promise<T> {
    return this.db.runTransaction(fn);
  }

  async getBalances(groupId: string, tx?: Transaction): Promise<BalancesDoc> {
    const snap = tx ? await tx.get(this.balancesRef(groupId)) : await this.balancesRef(groupId).get();
    return snap.exists ? (snap.data() as BalancesDoc) : emptyBalances();
  }

  async getSnapshot(groupId: string, expenseId: string, tx: Transaction): Promise<ExpenseSnapshotDoc | null> {
    const snap = await tx.get(this.snapshotRef(groupId, expenseId));
    return snap.exists ? (snap.data() as ExpenseSnapshotDoc) : null;
  }

  async getSettlement(groupId: string, settlementId: string, tx?: Transaction): Promise<SettlementDoc | null> {
    const ref = this.settlementRef(groupId, settlementId);
    const snap = tx ? await tx.get(ref) : await ref.get();
    return snap.exists ? (snap.data() as SettlementDoc) : null;
  }

  async getProfile(uid: string): Promise<PaymentProfileDoc | null> {
    const snap = await this.profileRef(uid).get();
    return snap.exists ? (snap.data() as PaymentProfileDoc) : null;
  }

  async listSettlements(groupId: string, limit: number, cursor?: string) {
    let q = this.settlementsCol(groupId).orderBy('createdAt', 'desc').limit(limit + 1);
    if (cursor) {
      const after = await this.settlementRef(groupId, cursor).get();
      if (after.exists) q = q.startAfter(after);
    }
    const snap = await q.get();
    const docs = snap.docs.slice(0, limit);
    return {
      items: docs.map((d) => ({ id: d.id, data: d.data() as SettlementDoc })),
      nextCursor: snap.docs.length > limit ? docs.at(-1)!.id : null,
    };
  }

  async balancesOfUser(uid: string) {
    const snap = await this.db.collection('balances').where('memberUids', 'array-contains', uid).get();
    return snap.docs.map((d) => ({ groupId: d.id, data: d.data() as BalancesDoc }));
  }

  async allBalances() {
    const snap = await this.db.collection('balances').get();
    return snap.docs.map((d) => ({ groupId: d.id, data: d.data() as BalancesDoc }));
  }

  async snapshotsOfGroup(groupId: string): Promise<ExpenseSnapshotDoc[]> {
    const snap = await this.db.collection('expenseSnapshots').where('groupId', '==', groupId).get();
    return snap.docs.map((d) => d.data() as ExpenseSnapshotDoc);
  }

  async settlementsOfGroup(groupId: string): Promise<SettlementDoc[]> {
    const snap = await this.settlementsCol(groupId).get();
    return snap.docs.map((d) => d.data() as SettlementDoc);
  }
}
