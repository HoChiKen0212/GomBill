import AsyncStorage from '@react-native-async-storage/async-storage';
import { initializeApp } from 'firebase/app';
import * as FirebaseAuth from 'firebase/auth';
import { connectAuthEmulator, initializeAuth, type Persistence } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore, type Firestore } from 'firebase/firestore';
import { env } from '@/shared/config/env';

/**
 * Một Firebase app, năm named database — mỗi service sở hữu một database (ADR-04).
 * App CHỈ ĐỌC các database này (rules chặn mọi lệnh ghi). Ghi luôn qua REST: xem ./api.ts.
 */
export const firebaseApp = initializeApp(env.firebase);

// getReactNativePersistence chỉ có trong bản React Native của firebase/auth;
// type chung của package không khai báo nên ép kiểu ở đây.
const { getReactNativePersistence } = FirebaseAuth as unknown as {
  getReactNativePersistence: (storage: typeof AsyncStorage) => Persistence;
};

export const auth = initializeAuth(firebaseApp, {
  persistence: getReactNativePersistence(AsyncStorage),
});

export const DATABASES = ['identity-db', 'group-db', 'expense-db', 'ledger-db', 'notification-db'] as const;
export type DatabaseId = (typeof DATABASES)[number];

const dbs = Object.fromEntries(DATABASES.map((id) => [id, getFirestore(firebaseApp, id)])) as Record<
  DatabaseId,
  Firestore
>;

export const identityDb = dbs['identity-db'];
export const groupDb = dbs['group-db'];
export const expenseDb = dbs['expense-db'];
export const ledgerDb = dbs['ledger-db'];
export const notificationDb = dbs['notification-db'];

if (env.useEmulators) {
  connectAuthEmulator(auth, `http://${env.emulatorHost}:9099`, { disableWarnings: true });
  for (const db of Object.values(dbs)) connectFirestoreEmulator(db, env.emulatorHost, 8080);
}
