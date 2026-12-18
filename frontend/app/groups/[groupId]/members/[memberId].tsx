import { Wash } from '@/shared/ui/Artwork';
import { useLocalSearchParams } from 'expo-router';
import { Text, View } from 'react-native';

import { Screen } from '@/shared/ui/Screen';

import { Row, ui } from '@/shared/ui/Kit';
import { LoadingState, ErrorState } from '@/shared/ui/States';
import { useGroup } from '@/features/groups/realtime/useGroup';
import { MemberActions } from '@/features/groups/components/MemberActions';
import { formatDate } from '@/shared/lib/date';
export default function Member() {
  const { memberId } = useLocalSearchParams<{ memberId: string }>();
  const { groupId } = useLocalSearchParams<{ groupId: string }>();
  const { view, loading } = useGroup(groupId);
  if (loading) return <LoadingState />;
  if (!view) return <ErrorState message="Không tìm thấy nhóm." />;
  const m = view.group.members[memberId];
  if (!m || m.status === 'REMOVED') return <ErrorState message="Không tìm thấy thành viên." />;
  return (
    <Screen>
      <View style={ui.hero}>
        <Wash dark />
        <Text style={ui.amount}>{m.displayName}</Text>
        <Text style={{ color: 'white' }}>{view.group.name}</Text>
      </View>
      <Row
        icon="person"
        title="Vai trò"
        detail={m.role === 'ADMIN' ? 'Quản trị viên' : m.status === 'GUEST' ? 'Khách' : 'Thành viên'}
      />
      <Row icon="calendar" title="Ngày tham gia" detail={formatDate(m.joinedAt)} />
      <MemberActions key={memberId} view={view} memberId={memberId} />
    </Screen>
  );
}
