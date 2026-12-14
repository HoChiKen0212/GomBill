import type { ReactNode } from 'react';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useBalances } from '../realtime/useBalances';
import { useSendReminder } from '../api/useBalanceCommands';
import type { GroupView } from '@/features/groups/realtime/useGroup';
import { ApiError } from '@/shared/lib/errors';
import { MoneyText } from '@/shared/ui/MoneyText';
import { EmptyState, LoadingState } from '@/shared/ui/States';
import { colors, space } from '@/shared/ui/theme';

/** S10 Tab Công nợ — áp dụng đúng các quy tắc suy ra ở balances/lib/derive.ts */
export function BalancesTab({ groupId, view }: { groupId: string; view: GroupView }) {
  const { view: b, loading } = useBalances(groupId, view.myMemberId);
  const remind = useSendReminder(groupId);

  if (loading) return <LoadingState />;
  if (!b) return <EmptyState message="Chưa có dữ liệu công nợ." />;
  if (b.allSettled) return <EmptyState message="Mọi người đã hết nợ 🎉" />;

  const lockedPayees = new Set(b.myPendingPayments.map((p) => p.to));
  const remindError = remind.error instanceof ApiError ? remind.error.userMessage() : null;

  return (
    <View style={styles.root}>
      <Text style={styles.muted}>Số dư của bạn</Text>
      <MoneyText amount={b.myNet} signed style={styles.big} />
      {b.myProvisional !== b.myNet ? (
        <Text style={styles.muted}>
          Sau khi các khoản đang chờ được xác nhận: <MoneyText amount={b.myProvisional} signed />
        </Text>
      ) : null}

      <Section title="Bạn cần trả">
        {b.toPay.map((s) => (
          <Row key={s.to} label={`→ ${view.memberName(s.to)}`} amount={s.amount}>
            <Pressable
              disabled={lockedPayees.has(s.to)}
              onPress={() =>
                router.push({
                  pathname: '/groups/[groupId]/settle/[toMemberId]',
                  params: { groupId, toMemberId: s.to, amount: String(s.amount) },
                })
              }
            >
              <Text style={styles.action}>Thanh toán</Text>
            </Pressable>
          </Row>
        ))}
      </Section>

      <Section title="Bạn sẽ nhận">
        {b.toReceive.map((s) => (
          <Row key={s.from} label={`${view.memberName(s.from)} →`} amount={s.amount}>
            <Pressable disabled={remind.isPending} onPress={() => remind.mutate(s.from)}>
              <Text style={styles.action}>Nhắc nợ</Text>
            </Pressable>
          </Row>
        ))}
        {remindError ? <Text style={styles.error}>{remindError}</Text> : null}
      </Section>

      <Section title="Đang chờ xác nhận">
        {[...b.awaitingMyConfirmation, ...b.myPendingPayments].map((p) => (
          <Row key={p.settlementId} label={`${view.memberName(p.from)} → ${view.memberName(p.to)}`} amount={p.amount}>
            <Pressable
              onPress={() =>
                router.push({
                  pathname: '/groups/[groupId]/settlements/[settlementId]',
                  params: { groupId, settlementId: p.settlementId },
                })
              }
            >
              <Text style={styles.action}>{p.to === view.myMemberId ? 'Xác nhận' : 'Chi tiết'}</Text>
            </Pressable>
          </Row>
        ))}
      </Section>
    </View>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

function Row({ label, amount, children }: { label: string; amount: number; children?: ReactNode }) {
  return (
    <View style={styles.row}>
      <Text style={styles.grow}>{label}</Text>
      <MoneyText amount={amount} />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.sm },
  big: { fontSize: 24, fontWeight: '700' },
  muted: { color: colors.textMuted },
  section: { gap: space.xs, marginTop: space.md },
  sectionTitle: { fontWeight: '700', color: colors.text },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm },
  grow: { flex: 1 },
  action: { color: colors.primary, fontWeight: '600' },
  error: { color: colors.negative },
});
