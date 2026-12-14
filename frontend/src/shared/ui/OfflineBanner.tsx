import { useNetInfo } from '@react-native-community/netinfo';
import { StyleSheet, Text, View } from 'react-native';
import { colors, space } from './theme';

/** MVP: đọc được khi offline (cache Firestore), ghi bắt buộc có mạng (G16). */
export function useIsOnline(): boolean {
  const { isConnected } = useNetInfo();
  return isConnected !== false;
}

export function OfflineBanner() {
  const online = useIsOnline();
  if (online) return null;
  return (
    <View style={styles.banner} accessibilityLiveRegion="polite">
      <Text style={styles.text}>Bạn đang offline — xem được dữ liệu đã tải, chưa lưu thay đổi được.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { backgroundColor: colors.pending, padding: space.sm },
  text: { color: '#fff', textAlign: 'center' },
});
