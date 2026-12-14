import { router } from 'expo-router';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useExpenses } from '../realtime/useExpenses';
import type { GroupView } from '@/features/groups/realtime/useGroup';
import { formatDate } from '@/shared/lib/date';
import { MoneyText } from '@/shared/ui/MoneyText';
import { EmptyState, LoadingState } from '@/shared/ui/States';
import { colors, space } from '@/shared/ui/theme';

/** S09 Tab Chi tiêu: danh sách realtime, mỗi mục hiện "A đã trả …" và phần của tôi */
export function ExpensesTab({ groupId, view }: { groupId: string; view: GroupView }) {
  const expenses = useExpenses(groupId);
  if (expenses.loading) return <LoadingState />;

  return (
    <View style={styles.root}>
      {!view.isArchived ? (
        <Pressable onPress={() => router.push({ pathname: '/groups/[groupId]/expenses/new', params: { groupId } })}>
          <Text style={styles.add}>➕ Thêm khoản chi</Text>
        </Pressable>
      ) : null}
      <FlatList
        data={expenses.data}
        keyExtractor={(e) => e.id}
        ListEmptyComponent={<EmptyState message="Chưa có khoản chi nào." />}
        renderItem={({ item }) => {
          const mine = item.splits.find((s) => s.memberId === view.myMemberId)?.owedAmount ?? 0;
          return (
            <Pressable
              style={styles.row}
              onPress={() =>
                router.push({ pathname: '/groups/[groupId]/expenses/[expenseId]', params: { groupId, expenseId: item.id } })
              }
            >
              <View style={styles.grow}>
                <Text style={styles.title}>
                  {item.title}
                  {item.receiptPath ? ' 🧾' : ''}
                </Text>
                <Text style={styles.muted}>
                  {view.memberName(item.paidBy)} đã trả · {formatDate(item.expenseDate)}
                </Text>
              </View>
              <View style={styles.right}>
                <MoneyText amount={item.totalAmount} />
                <Text style={styles.muted}>Phần bạn: </Text>
                <MoneyText amount={mine} />
              </View>
            </Pressable>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, gap: space.md },
  add: { color: colors.primary, fontWeight: '600' },
  row: { flexDirection: 'row', paddingVertical: space.md, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  grow: { flex: 1 },
  right: { alignItems: 'flex-end' },
  title: { fontWeight: '600', color: colors.text },
  muted: { color: colors.textMuted, fontSize: 12 },
});
