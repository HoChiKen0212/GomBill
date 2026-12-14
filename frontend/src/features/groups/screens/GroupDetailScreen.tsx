import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useGroup } from '../realtime/useGroup';
import { BalancesTab } from '@/features/balances/components/BalancesTab';
import { ExpensesTab } from '@/features/expenses/components/ExpensesTab';
import { isPermissionDenied } from '@/shared/lib/errors';
import { ErrorState, LoadingState } from '@/shared/ui/States';
import { colors, space } from '@/shared/ui/theme';

type Tab = 'expenses' | 'balances' | 'members';
const TABS: { key: Tab; label: string }[] = [
  { key: 'expenses', label: 'Chi tiêu' },
  { key: 'balances', label: 'Công nợ' },
  { key: 'members', label: 'Thành viên' },
];

/** S09–S11 Chi tiết nhóm: Chi tiêu | Công nợ | Thành viên */
export function GroupDetailScreen() {
  const { groupId, tab: initialTab } = useLocalSearchParams<{ groupId: string; tab?: Tab }>();
  const [tab, setTab] = useState<Tab>(initialTab ?? 'expenses');
  const { view, loading, error } = useGroup(groupId);

  // Bị xóa khỏi nhóm → rules từ chối đọc → về Dashboard (FE-01 mục 3.1)
  useEffect(() => {
    if (isPermissionDenied(error)) router.replace('/');
  }, [error]);

  if (loading) return <LoadingState />;
  if (!view) return <ErrorState message="Không tìm thấy nhóm." />;

  return (
    <View style={styles.root}>
      <Text style={styles.title}>{view.group.name}</Text>
      <View style={styles.tabs} accessibilityRole="tablist">
        {TABS.map((t) => (
          <Pressable key={t.key} accessibilityRole="tab" accessibilityState={{ selected: tab === t.key }} onPress={() => setTab(t.key)}>
            <Text style={[styles.tab, tab === t.key && styles.tabActive]}>{t.label}</Text>
          </Pressable>
        ))}
      </View>
      {tab === 'expenses' ? <ExpensesTab groupId={groupId} view={view} /> : null}
      {tab === 'balances' ? <BalancesTab groupId={groupId} view={view} /> : null}
      {tab === 'members' ? (
        // TODO(FE): S11 danh sách thành viên, nút Mời (S17), Thêm khách (S18), Rời nhóm (useLeaveGroup)
        <View style={styles.todo}>
          {view.activeMembers.map((m) => (
            <Text key={m.memberId}>
              {m.displayName}
              {m.status === 'GUEST' ? ' (khách)' : ''}
              {m.role === 'ADMIN' ? ' · Quản trị' : ''}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, padding: space.lg, gap: space.md, backgroundColor: colors.background },
  title: { fontSize: 22, fontWeight: '700', color: colors.text },
  tabs: { flexDirection: 'row', gap: space.lg },
  tab: { color: colors.textMuted, paddingVertical: space.sm },
  tabActive: { color: colors.primary, fontWeight: '700' },
  todo: { gap: space.sm },
});
