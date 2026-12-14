import {
  collection,
  doc,
  type CollectionReference,
  type DocumentReference,
  type Firestore,
} from 'firebase/firestore';
import { expenseDb, groupDb, identityDb, ledgerDb, notificationDb } from './firebase';
import type { BalancesDoc, ExpenseDoc, GroupDoc, InboxDoc, SettlementDoc, UserDoc } from './models';

/**
 * Đường dẫn đọc realtime — một chỗ duy nhất, khớp bảng docs/04 mục 1.
 * Không có hàm ghi nào ở đây: app không được ghi Firestore.
 */
const col = <T>(db: Firestore, path: string, ...segments: string[]) =>
  collection(db, path, ...segments) as CollectionReference<T>;
const ref = <T>(db: Firestore, path: string, ...segments: string[]) =>
  doc(db, path, ...segments) as DocumentReference<T>;

export const refs = {
  user: (uid: string) => ref<UserDoc>(identityDb, 'users', uid),
  groups: () => col<GroupDoc>(groupDb, 'groups'),
  group: (groupId: string) => ref<GroupDoc>(groupDb, 'groups', groupId),
  expenses: (groupId: string) => col<ExpenseDoc>(expenseDb, 'groups', groupId, 'expenses'),
  expense: (groupId: string, expenseId: string) => ref<ExpenseDoc>(expenseDb, 'groups', groupId, 'expenses', expenseId),
  balances: (groupId: string) => ref<BalancesDoc>(ledgerDb, 'balances', groupId),
  settlements: (groupId: string) => col<SettlementDoc>(ledgerDb, 'groups', groupId, 'settlements'),
  settlement: (groupId: string, settlementId: string) =>
    ref<SettlementDoc>(ledgerDb, 'groups', groupId, 'settlements', settlementId),
  inbox: (uid: string) => col<InboxDoc>(notificationDb, 'users', uid, 'inbox'),
};
