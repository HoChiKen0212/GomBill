import { useLocalSearchParams } from 'expo-router';
import { Alert, Share, Text, View } from 'react-native';
import { useGroupDetails, useRotateInviteCode } from '@/features/groups/api/useGroupCommands';
import { env } from '@/shared/config/env';
import { confirmAction } from '@/shared/ui/confirmAction';
import { RequestError } from '@/shared/ui/RequestError';

import { Screen } from '@/shared/ui/Screen';
import { SavingButton as Button } from '@/shared/ui/SavingButton';
import { ui } from '@/shared/ui/Kit';
import { LoadingState, ErrorState } from '@/shared/ui/States';
import { useGroup } from '@/features/groups/realtime/useGroup';
import QRCode from 'react-native-qrcode-svg';
export default function Invite() {
  const { groupId } = useLocalSearchParams<{ groupId: string }>();
  const { view, loading } = useGroup(groupId);
  const rotate = useRotateInviteCode(groupId);
  const details = useGroupDetails(groupId, !!view?.isAdmin && !view.readOnly);
  if (loading) return <LoadingState />;
  if (!view) return <ErrorState message="Không tìm thấy nhóm." />;
  if (!view.isAdmin || view.readOnly)
    return <ErrorState message="Chỉ quản trị viên nhóm đang hoạt động mới có thể mời." />;
  const code = view.group.inviteCode;
  const invite = details.data?.inviteCode === code ? details.data.inviteDeepLink : undefined;
  const link = invite || env.publicAppUrl + '/join/' + code;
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
      <Button title="Chia sẻ liên kết" disabled={rotate.isPending}
        onPress={() => void Share.share({ message: link }).catch(() => Alert.alert('Không thể chia sẻ liên kết.'))} />
      <Button title="Đổi mã mời" variant="secondary" saving={rotate.isPending}
        onPress={() => confirmAction('Đổi mã mời?', 'Mã QR và liên kết cũ sẽ ngừng hoạt động.',
          'Đổi mã', () => rotate.mutate())} />
      <RequestError error={rotate.error} />
    </Screen>
  );
}
