import { Alert } from 'react-native';
import { useAuth } from './AuthProvider';

export function useConfirmSignOut() {
  const { state, signOut } = useAuth();
  return () =>
    Alert.alert(
      'Đăng xuất?',
      state.status === 'demo'
        ? 'Bạn có thể vào lại bản demo từ màn hình đăng nhập.'
        : 'Bạn sẽ cần đăng nhập lại để xem các nhóm.',
      [
        { text: 'Ở lại', style: 'cancel' },
        {
          text: 'Đăng xuất',
          style: 'destructive',
          onPress: () => void signOut().catch(() => Alert.alert('Đăng xuất chưa thành công')),
        },
      ],
    );
}
