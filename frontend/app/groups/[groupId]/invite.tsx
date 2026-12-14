import { PlaceholderScreen } from '@/shared/ui/PlaceholderScreen';

export default function Route() {
  return (
    <PlaceholderScreen
      code="S17 · US-02, US-03"
      title="Mời thành viên (QR / link / danh bạ)"
      reads={['group-db/groups/{g} (inviteCode, chỉ Admin)']}
      writes={['POST invite-code:rotate']}
      hooks={['useGroup', 'react-native-qrcode-svg', 'expo-contacts (chỉ đọc trên máy)']}
    />
  );
}
