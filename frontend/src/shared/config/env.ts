/**
 * Biến môi trường công khai (EXPO_PUBLIC_*). Expo thay giá trị lúc build,
 * nên phải viết đầy đủ `process.env.EXPO_PUBLIC_X` — không truy cập động.
 */
export const env = {
  apiBaseUrl: process.env.EXPO_PUBLIC_API_BASE_URL ?? 'http://10.0.2.2:3000',
  useEmulators: process.env.EXPO_PUBLIC_USE_EMULATORS === 'true',
  emulatorHost: process.env.EXPO_PUBLIC_EMULATOR_HOST ?? '10.0.2.2',
  firebase: {
    apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY ?? 'demo-key',
    authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
    projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID ?? 'demo-gombill',
    storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
    appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
  },
  /** Link mời/nhận hồ sơ (docs/04 mục 4) */
  publicAppUrl: 'https://gombill.app',
} as const;
