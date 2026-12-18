import { router } from 'expo-router';
import { FlatList, Text, View } from 'react-native';
import { useExpenses } from '../realtime/useExpenses';
import type { GroupView } from '@/features/groups/realtime/useGroup';
import { formatDate } from '@/shared/lib/date';
import { formatVnd } from '@/shared/lib/money';
import { EmptyState, LoadingState, ErrorState } from '@/shared/ui/States';
import { GroupArt } from '@/shared/ui/Artwork';
import { Reveal, Tap } from '@/shared/ui/Motion';
import { Glyph } from '@/shared/ui/Glyph';
import { ui } from '@/shared/ui/Kit';
import { colors as c } from '@/shared/ui/theme';

export function ExpensesTab({ groupId, view }: { groupId: string; view: GroupView }) {
  const expenses = useExpenses(groupId);
  if (expenses.loading) return <LoadingState />;
  if (expenses.error) return <ErrorState message="Không tải được khoản chi." />;
  return (
    <FlatList
      data={expenses.data}
      keyExtractor={(e) => e.id}
      contentContainerStyle={{ padding: 18, gap: 14 }}
      showsVerticalScrollIndicator={false}
      ListHeaderComponent={
        !view.readOnly ? (
          <Tap
            style={[
              ui.line,
              { backgroundColor: c.primary, justifyContent: 'center', borderRadius: 17, padding: 15 },
            ]}
            onPress={() => router.push({ pathname: '/groups/[groupId]/expenses/new', params: { groupId } })}
          >
            <Glyph name="plus" color="white" size={20} />
            <Text style={[ui.bold, { color: 'white' }]}>Thêm khoản chi</Text>
          </Tap>
        ) : undefined
      }
      ListEmptyComponent={<EmptyState message="Chưa có khoản chi nào." />}
      renderItem={({ item, index }) => {
        const mine = item.splits.find((s) => s.memberId === view.myMemberId)?.owedAmount ?? 0;
        const date = formatDate(item.expenseDate);
        return (
          <Reveal delay={Math.min(index, 5) * 60}>
            {(!index || formatDate(expenses.data?.[index - 1]?.expenseDate) !== date) && (
              <Text style={[ui.note, { fontWeight: '600', marginBottom: 9 }]}>{date}</Text>
            )}
            <Tap
              style={ui.card}
              onPress={() =>
                router.push({
                  pathname: '/groups/[groupId]/expenses/[expenseId]',
                  params: { groupId, expenseId: item.id },
                })
              }
            >
              <View style={ui.line}>
                <GroupArt name={item.title} size={46} />
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={ui.bold}>{item.title}</Text>
                  <Text style={ui.note}>
                    {item.paidBy === view.myMemberId ? 'Bạn' : view.memberName(item.paidBy)} đã trả
                  </Text>
                </View>
                <Text numberOfLines={1} adjustsFontSizeToFit style={[ui.bold, { maxWidth: '39%' }]}>
                  {formatVnd(item.totalAmount)}
                </Text>
              </View>
              <View style={[ui.line, { borderTopWidth: 1, borderColor: c.border, paddingTop: 11 }]}>
                <Text style={[ui.note, { flex: 1 }]}>Phần của bạn</Text>
                <Text style={ui.link}>{formatVnd(mine)}</Text>
                <Glyph name="chevron" size={16} color={c.primary} />
              </View>
            </Tap>
          </Reveal>
        );
      }}
    />
  );
}
