import { getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';

let app: App | undefined;

/**
 * Khởi tạo firebase-admin một lần. Trên Cloud Run dùng Application Default Credentials;
 * ở local, SDK tự nối emulator qua FIRESTORE_EMULATOR_HOST / FIREBASE_AUTH_EMULATOR_HOST / FIREBASE_STORAGE_EMULATOR_HOST.
 */
export function firebaseApp(projectId?: string): App {
  if (app) return app;
  app = getApps()[0] ?? initializeApp(projectId ? { projectId } : undefined);
  return app;
}

const dbs = new Map<string, Firestore>();

/** Firestore named database của service. Mỗi service chỉ được mở database của chính nó (ADR-03). */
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
