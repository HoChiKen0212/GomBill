import { getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';

let app: App | undefined;

/** Ở local SDK tự nối emulator qua các biến *_EMULATOR_HOST; Cloud Run dùng ADC. */
export function firebaseApp(projectId?: string): App {
  if (app) return app;
  app = getApps()[0] ?? initializeApp(projectId ? { projectId } : undefined);
  return app;
}

const dbs = new Map<string, Firestore>();

/** ADR-03: mỗi service chỉ mở database của chính nó. */
export function serviceFirestore(databaseId: string, projectId?: string): Firestore {
  let db = dbs.get(databaseId);
  if (!db) {
    db = getFirestore(firebaseApp(projectId), databaseId);
    db.settings({ ignoreUndefinedProperties: true });
    dbs.set(databaseId, db);
  }
  return db;
}

export const firebaseAuth = () => getAuth(firebaseApp());
export const firebaseStorage = () => getStorage(firebaseApp());
