import type { ExpoConfig } from 'expo/config';
const { imageMessages }: typeof import('./src/i18n/vi') = require('./src/i18n/vi.ts');

/**
 * Cấu hình Expo theo môi trường (FE-01 mục 6).
 * APP_ENV do EAS profile đặt (development | preview | production).
 * Mọi giá trị app đọc lúc chạy đi qua EXPO_PUBLIC_* — app không chứa bí mật nào.
 */
const APP_ENV = process.env.APP_ENV ?? 'development';
const isProd = APP_ENV === 'production';

/**
 * SIDELOAD=true: bản iOS cài bằng Sideloadly với Apple ID MIỄN PHÍ (GitHub Actions — FE-05).
 * Apple ID miễn phí không cấp quyền Push (aps-environment) và Associated Domains,
 * nên bỏ hai thứ này để Sideloadly ký được. App vẫn chạy; push và Universal Links tắt,
 * link mời mở bằng scheme gombill:// hoặc quét QR trong app.
 */
const SIDELOAD = process.env.SIDELOAD === 'true';

/**
 * LAN_DEMO=true: bản demo nối vào emulator + dev-gateway chạy trên laptop qua http (FE-05 mục 7).
 * Cho phép HTTP tới mọi địa chỉ (gồm IP LAN và IP Tailscale 100.x), chỉ dùng cho bản demo này.
 */
const LAN_DEMO = process.env.LAN_DEMO === 'true';

const config: ExpoConfig = {
  // Tên dưới icon: bản preview/production dùng để demo nên chỉ "GomBill"; môi trường vẫn phân biệt qua bundle ID
  name: APP_ENV === 'development' ? 'GomBill (dev)' : 'GomBill',
  slug: 'gombill',
  scheme: 'gombill',
  version: '0.1.0',
  // 1024×1024, không trong suốt — nguồn: assets/icon-source.svg
  icon: './assets/icon.png',
  orientation: 'portrait',
  userInterfaceStyle: 'automatic',
  ios: {
    bundleIdentifier: isProd ? 'app.gombill' : `app.gombill.${APP_ENV}`,
    // Universal Links cho https://gombill.app/join/{code} và /claim/{token} (docs/04 mục 4)
    associatedDomains: SIDELOAD ? [] : ['applinks:gombill.app'],
    infoPlist: {
      // Cho phép gọi API http trên mạng LAN khi thử bản sideload với backend chạy trên máy dev.
      // LAN_DEMO chỉ đặt NSAllowsArbitraryLoads: từ iOS 10, nếu có thêm NSAllowsLocalNetworking thì
      // iOS BỎ QUA NSAllowsArbitraryLoads → HTTP tới IP Tailscale 100.x bị chặn (Safari vẫn mở được).
      NSAppTransportSecurity: LAN_DEMO ? { NSAllowsArbitraryLoads: true } : { NSAllowsLocalNetworking: true },
      // iOS 14+ hỏi quyền "Mạng cục bộ" khi app gọi máy trong cùng Wi-Fi
      NSLocalNetworkUsageDescription: 'GomBill kết nối máy chủ thử nghiệm trong cùng mạng Wi-Fi.',
    },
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
    ['expo-camera', { cameraPermission: imageMessages.cameraPermission, microphonePermission: false, recordAudioAndroid: false }],
    ['expo-contacts', { contactsPermission: 'GomBill đọc danh bạ trên máy để bạn chọn người muốn mời. Danh bạ không được gửi lên máy chủ.' }],
    ['expo-image-picker', {
      cameraPermission: imageMessages.cameraPermission,
      photosPermission: imageMessages.photosPermission,
      microphonePermission: false,
    }],
    // Plugin này thêm entitlement aps-environment — Apple ID miễn phí không ký được nên bỏ khi SIDELOAD
    ...(SIDELOAD ? [] : ['expo-notifications']),
  ],
  experiments: { typedRoutes: true },
  extra: {
    appEnv: APP_ENV,
    sideload: SIDELOAD,
    lanDemo: LAN_DEMO,
    eas: { projectId: process.env.EAS_PROJECT_ID ?? '' },
  },
};

export default config;
