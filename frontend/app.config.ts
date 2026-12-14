import type { ExpoConfig } from 'expo/config';

/**
 * Cấu hình Expo theo môi trường (FE-01 mục 6).
 * APP_ENV do EAS profile đặt (development | preview | production).
 * Mọi giá trị app đọc lúc chạy đi qua EXPO_PUBLIC_* — app không chứa bí mật nào.
 */
const APP_ENV = process.env.APP_ENV ?? 'development';
const isProd = APP_ENV === 'production';

const config: ExpoConfig = {
  name: isProd ? 'GomBill' : `GomBill (${APP_ENV})`,
  slug: 'gombill',
  scheme: 'gombill',
  version: '0.1.0',
  orientation: 'portrait',
  userInterfaceStyle: 'automatic',
  ios: {
    bundleIdentifier: isProd ? 'app.gombill' : `app.gombill.${APP_ENV}`,
    // Universal Links cho https://gombill.app/join/{code} và /claim/{token} (docs/04 mục 4)
    associatedDomains: ['applinks:gombill.app'],
  },
  android: {
    package: isProd ? 'app.gombill' : `app.gombill.${APP_ENV}`,
    intentFilters: [
      {
        action: 'VIEW',
        autoVerify: true,
        data: [
          { scheme: 'https', host: 'gombill.app', pathPrefix: '/join' },
          { scheme: 'https', host: 'gombill.app', pathPrefix: '/claim' },
        ],
        category: ['BROWSABLE', 'DEFAULT'],
      },
    ],
  },
  plugins: [
    'expo-router',
    ['expo-camera', { cameraPermission: 'GomBill dùng camera để quét mã mời nhóm.' }],
    ['expo-contacts', { contactsPermission: 'GomBill đọc danh bạ trên máy để bạn chọn người muốn mời. Danh bạ không được gửi lên máy chủ.' }],
    ['expo-image-picker', { photosPermission: 'GomBill cần ảnh để đính kèm hóa đơn.' }],
    'expo-notifications',
  ],
  experiments: { typedRoutes: true },
  extra: {
    appEnv: APP_ENV,
    eas: { projectId: process.env.EAS_PROJECT_ID ?? '' },
  },
};

export default config;
