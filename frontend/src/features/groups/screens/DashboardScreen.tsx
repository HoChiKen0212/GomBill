import { router } from 'expo-router';
import { useEffect } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useMyGroups } from '../realtime/useMyGroups';
import { consumePendingLink } from '@/features/auth/pendingLink';
import { useSummary } from '@/features/balances/api/useBalanceCommands';
import { useMe } from '@/features/profile/realtime/useMe';
import { MoneyText } from '@/shared/ui/MoneyText';
import { EmptyState, ErrorState, LoadingState } from '@/shared/ui/States';
import { colors, radius, space } from '@/shared/ui/theme';

/**
 * S05 Dashboard — màn MẪU cho cách ghép dữ liệu:
 * realtime (useMyGroups, useMe) + REST (useSummary) + trạng thái chuẩn.
 */
export function DashboardScreen() {
  const groups = useMyGroups();
  const summary = useSummary();
  const me = useMe();

  // Link mời/nhận hồ sơ mở trước khi đăng nhập → xử lý ngay sau khi vào app
  useEffect(() => {
    void consumePendingLink().then((href) => href && router.push(href));
  }, []);

  if (groups.loading) return <LoadingState />;
  if (groups.error) return <ErrorState message="Không tải được danh sách nhóm." />;

  return (
    <View style={styles.root}>
      <View style={styles.summary}>
        <View>
          <Text style={styles.muted}>Bạn đang nợ</Text>
          <MoneyText amount={-(summary.data?.totalOwing ?? 0)} signed style={styles.big} />
        </View>
        <View>
          <Text style={styles.muted}>Bạn sắp nhận</Text>
          <MoneyText amount={summary.data?.totalReceiving ?? 0} signed style={styles.big} />
        </View>
      </View>

      {me.data && !me.data.paymentAccount ? (
        <Pressable style={styles.banner} onPress={() => router.push('/settings/bank')}>
          <Text>Thêm tài khoản ngân hàng để bạn bè trả tiền cho bạn</Text>
        </Pressable>
      ) : null}

      <View style={styles.actions}>
        <Pressable onPress={() => router.push('/groups/new')}>
          <Text style={styles.link}>➕ Tạo nhóm</Text>
        </Pressable>
        <Pressable onPress={() => router.push('/scan')}>
          <Text style={styles.link}>Quét mã tham gia</Text>
        </Pressable>
      </View>

      <FlatList
        data={groups.data}
        keyExtractor={(g) => g.id}
        ListEmptyComponent={
          <EmptyState message="Chưa có nhóm nào — tạo nhóm đầu tiên hoặc quét mã của bạn bè" />
        }
        renderItem={({ item }) => (
          <Pressable
            style={styles.row}
            onPress={() => router.push({ pathname: '/groups/[groupId]', params: { groupId: item.id } })}
          >
            <Text style={styles.groupName}>{item.name}</Text>
            <Text style={styles.muted}>
              {item.memberUids.length} thành viên{item.status === 'ARCHIVED' ? ' · Đã lưu trữ' : ''}
            </Text>
          </Pressable>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, padding: space.lg, gap: space.md, backgroundColor: colors.background },
  summary: { flexDirection: 'row', justifyContent: 'space-between', backgroundColor: colors.surface, padding: space.lg, borderRadius: radius.lg },
  big: { fontSize: 20, fontWeight: '700' },
  muted: { color: colors.textMuted },
  banner: { backgroundColor: '#FFF4E5', padding: space.md, borderRadius: radius.md },
  actions: { flexDirection: 'row', gap: space.lg },
  link: { color: colors.primary, fontWeight: '600' },
  row: { paddingVertical: space.md, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  groupName: { fontSize: 16, fontWeight: '600', color: colors.text },
});
