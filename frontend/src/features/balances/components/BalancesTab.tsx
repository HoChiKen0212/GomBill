import type { ReactNode } from 'react';
import { router } from 'expo-router';
import { Tap as Pressable } from '@/shared/ui/Motion';
import { Alert, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import type { Transfer } from '@/data/models';
import { useBalances } from '../realtime/useBalances';
import { SettlementHistory } from '@/features/settlements/components/SettlementHistory';
import { useSendReminder } from '../api/useBalanceCommands';
import { useCreateClaimLink } from '@/features/groups/api/useGroupCommands';
import type { GroupView } from '@/features/groups/realtime/useGroup';
import { ApiError } from '@/shared/lib/errors';
import { MoneyText } from '@/shared/ui/MoneyText';
import { RequestError } from '@/shared/ui/RequestError';
import { EmptyState, LoadingState } from '@/shared/ui/States';
import { colors, space } from '@/shared/ui/theme';

/** S10 Tab Công nợ — áp dụng đúng các quy tắc suy ra ở balances/lib/derive.ts */
export function BalancesTab({ groupId, view }: { groupId: string; view: GroupView }) {
  const { view: b, updating, loading, error } = useBalances(groupId, view.myMemberId);
  const remind = useSendReminder(groupId);

  if (loading) return <LoadingState />;
  if (error) return <EmptyState message="Không tải được công nợ của nhóm." />;
  const updateNotice = updating ? (
    <Text accessibilityLiveRegion="polite" style={styles.updating}>Đang cập nhật số dư…</Text>
  ) : null;
  if (!b || b.allSettled) return (
    <ScrollView contentContainerStyle={styles.root}>
      {updateNotice ?? <EmptyState message={b ? 'Mọi người đã hết nợ 🎉' : 'Chưa có dữ liệu công nợ.'} />}
      <SettlementHistory view={view} />
    </ScrollView>
  );

  const lockedPayees = new Set(b.myPendingPayments.map((p) => p.to));
  const remindError = remind.error instanceof ApiError ? remind.error.userMessage() : null;

  return (
    <ScrollView contentContainerStyle={styles.root}>
      {updateNotice}
      <Text style={styles.muted}>Số dư của bạn</Text>
      <MoneyText amount={b.myNet} signed style={styles.big} />
      {b.myProvisional !== b.myNet ? (
        <Text style={styles.muted}>
          Sau khi các khoản đang chờ được xác nhận: <MoneyText amount={b.myProvisional} signed />
        </Text>
      ) : null}

      {b.toPay.length > 0 && (
        <Section title="Bạn cần trả">
          {b.toPay.map((s) => (
            <Row key={s.to} label={`→ ${view.memberName(s.to)}`} amount={s.amount}>
              {!view.readOnly && (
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
              )}
            </Row>
          ))}
        </Section>
      )}

      {b.toReceive.length > 0 && (
        <Section title="Bạn sẽ nhận">
          {b.toReceive.map((s) => view.group.members[s.from]?.status === 'GUEST' ? (
            <GuestReceivable key={s.from} transfer={s} view={view} />
          ) : (
            <Row key={s.from} label={`${view.memberName(s.from)} →`} amount={s.amount}>
              {!view.readOnly && view.group.members[s.from]?.status === 'ACTIVE' && (
                <Pressable disabled={remind.isPending} onPress={() => remind.mutate(s.from)}>
                  <Text style={styles.action}>Nhắc nợ</Text>
                </Pressable>
              )}
            </Row>
          ))}
          {remindError ? <Text style={styles.error}>{remindError}</Text> : null}
        </Section>
      )}

      {b.awaitingMyConfirmation.length + b.myPendingPayments.length > 0 && (
        <Section title="Đang chờ xác nhận">
          {[...b.awaitingMyConfirmation, ...b.myPendingPayments].map((p) => (
            <Row
              key={p.settlementId}
              label={`${view.memberName(p.from)} → ${view.memberName(p.to)}`}
              amount={p.amount}
            >
              <Pressable
                onPress={() =>
                  router.push({
                    pathname: '/groups/[groupId]/settlements/[settlementId]',
                    params: { groupId, settlementId: p.settlementId },
                  })
                }
              >
                <Text style={styles.action}>{!view.readOnly && p.to === view.myMemberId ? 'Xác nhận' : 'Chi tiết'}</Text>
              </Pressable>
            </Row>
          ))}
        </Section>
      )}
      {!view.readOnly && (
        <Pressable
          onPress={() => router.push({ pathname: '/groups/[groupId]/record-payment', params: { groupId } })}
        >
          <Text style={[styles.action, { paddingVertical: 16 }]}>Ghi nhận tiền mặt</Text>
        </Pressable>
      )}
      <SettlementHistory view={view} />
    </ScrollView>
  );
}

function GuestReceivable({ transfer, view }: { transfer: Transfer; view: GroupView }) {
  const { from, to, amount } = transfer;
  const groupId = view.group.id;
  const name = view.memberName(from);
  const writable = !view.readOnly && to === view.myMemberId;

  return (
    <View style={styles.guest}>
      <Row label={name} amount={amount}>
        {writable && (
          <Pressable
            accessibilityLabel={`Đã nhận tiền từ ${name}`}
            onPress={() => router.push({
              pathname: '/groups/[groupId]/record-payment',
              params: { groupId, fromMemberId: from, toMemberId: to, amount: String(amount) },
            })}
          >
            <Text style={styles.action}>Đã nhận</Text>
          </Pressable>
        )}
      </Row>
      <Text style={styles.hint}>
        {name} là khách, chưa có tài khoản GomBill.
        {writable && ' Khi nhận được tiền, hãy bấm “Đã nhận” để cập nhật công nợ.'}
      </Text>
      {writable && view.isAdmin && <InviteGuest groupId={groupId} memberId={from} name={name} />}
    </View>
  );
}

function InviteGuest({ groupId, memberId, name }: { groupId: string; memberId: string; name: string }) {
  const claim = useCreateClaimLink(groupId, memberId);
  return (
    <>
      <Pressable
        accessibilityLabel={`Mời ${name} nhận hồ sơ`}
        disabled={claim.isPending}
        onPress={() => claim.mutate(undefined, {
          onSuccess: ({ claimLink }) => {
            void Share.share({ message: claimLink }).catch(() => Alert.alert('Không mở được trình chia sẻ.'));
          },
        })}
      >
        <Text style={styles.invite}>{claim.isPending ? 'Đang tạo liên kết…' : 'Mời nhận hồ sơ'}</Text>
      </Pressable>
      <RequestError error={claim.error} fallback="Không tạo được liên kết nhận hồ sơ." />
    </>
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
  root: { padding: 18, gap: space.sm },
  updating: { color: colors.primary, fontWeight: '600', paddingVertical: space.sm },
  big: { fontSize: 32, fontWeight: '700' },
  muted: { color: colors.textMuted },
  section: { backgroundColor: 'white', padding: 18, borderRadius: 22, gap: space.xs, marginTop: space.md },
  sectionTitle: { fontWeight: '700', color: colors.text },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm },
  grow: { flex: 1 },
  guest: { paddingBottom: space.sm },
  hint: { color: colors.textMuted, lineHeight: 20 },
  invite: { color: colors.primary, fontWeight: '700', paddingVertical: space.md },
  action: {
    padding: 10,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: colors.lavender,
    textAlign: 'center',
    color: colors.primary,
    fontWeight: '600',
  },
  error: { color: colors.negative },
});
