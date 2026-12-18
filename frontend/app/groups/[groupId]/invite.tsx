import { useLocalSearchParams } from 'expo-router';
import { Text, View } from 'react-native';

import { Screen } from '@/shared/ui/Screen';
import { SavingButton as Button } from '@/shared/ui/SavingButton';
import { ui } from '@/shared/ui/Kit';
import { LoadingState, ErrorState } from '@/shared/ui/States';
import { useGroup } from '@/features/groups/realtime/useGroup';
import QRCode from 'react-native-qrcode-svg';
import { Share } from 'react-native';
export default function Invite() {
  const { groupId } = useLocalSearchParams<{ groupId: string }>();
  const { view, loading } = useGroup(groupId);
  if (loading) return <LoadingState />;
  if (!view) return <ErrorState message="Không tìm thấy nhóm." />;
  if (!view.isAdmin || view.isArchived)
    return <ErrorState message="Chỉ quản trị viên nhóm đang hoạt động mới có thể mời." />;
  const link = 'https://gombill.app/join/' + view.group.inviteCode;
  return (
    <Screen>
      <Text style={ui.heading}>{view.group.name}</Text>
      <View style={[ui.card, { alignItems: 'center', paddingVertical: 32, gap: 24 }]}>
        <QRCode value={link} size={200} />
        <Text selectable style={ui.heading}>
          {view.group.inviteCode}
        </Text>
      </View>
      <Text style={ui.note}>Bạn bè có thể quét mã QR hoặc nhập mã mời trong GomBill.</Text>
      <Button title="Chia sẻ liên kết" onPress={() => void Share.share({ message: link })} />
    </Screen>
  );
}
