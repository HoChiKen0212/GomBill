import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Href } from 'expo-router';

/**
 * Link mời/nhận hồ sơ mở khi chưa đăng nhập: lưu lại, đăng nhập xong mới xử lý (docs/04 mục 4).
 * Màn hình sau đăng nhập (Dashboard) gọi `consumePendingLink()` và chuyển tới nếu có.
 */
const KEY = 'gombill.pendingLink';

export async function savePendingLink(href: string): Promise<void> {
  await AsyncStorage.setItem(KEY, href);
}

export async function consumePendingLink(): Promise<Href | null> {
  const href = await AsyncStorage.getItem(KEY);
  if (href) await AsyncStorage.removeItem(KEY);
  return href as Href | null;
}
