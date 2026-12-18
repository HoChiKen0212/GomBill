import { Tap as Pressable } from '@/shared/ui/Motion';
import { Field } from '@/shared/ui/Kit';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import type { ExpenseDoc, WithId } from '@/data/models';
import { useCreateExpense, useUpdateExpense } from '../api/useExpenseCommands';
import { exactRemaining, previewSplits, type SplitFormState, type SplitMode } from '../lib/preview';
import { useGroup } from '@/features/groups/realtime/useGroup';
import { ApiError } from '@/shared/lib/errors';
import { formatDigits, parseAmount, sanitizeAmountInput } from '@/shared/lib/money';
import { MoneyText } from '@/shared/ui/MoneyText';
import { SavingButton } from '@/shared/ui/SavingButton';
import { Screen } from '@/shared/ui/Screen';
import { LoadingState } from '@/shared/ui/States';
import { colors, radius, space } from '@/shared/ui/theme';

const MODES: { key: SplitMode; label: string }[] = [
  { key: 'EQUAL', label: 'Chia đều' },
  { key: 'EXACT', label: 'Số tiền cụ thể' },
  { key: 'PERCENT', label: 'Theo %' },
];

/**
 * S12 Thêm khoản chi — màn MẪU cho luồng ghi:
 * form giữ chuỗi chữ số → xem trước bằng domain-core → POST kèm Idempotency-Key → đóng màn.
 * TODO(FE): ảnh hóa đơn (useUploadReceipt), MemberPicker, chọn ngày, react-hook-form + zod.
 */
export function AddExpenseScreen({ initial }: { initial?: WithId<ExpenseDoc> }) {
  const [original] = useState(initial);
  const input = original?.splitInput;
  const { groupId } = useLocalSearchParams<{ groupId: string }>();
  const { view } = useGroup(groupId);
  const add = useCreateExpense(groupId),
    update = useUpdateExpense(groupId, original?.id ?? '');
  const create = original ? update : add;

  const [title, setTitle] = useState(original?.title ?? '');
  const [amountDigits, setAmountDigits] = useState(original ? String(original.totalAmount) : '');
  const [paidBy, setPaidBy] = useState<string | null>(original?.paidBy ?? null);
  const [split, setSplit] = useState<SplitFormState>({
    mode: input?.type ?? 'EQUAL',
    memberIds: input?.type === 'EQUAL' ? input.memberIds : [],
    exact:
      input?.type === 'EXACT' ? Object.fromEntries(input.items.map((i) => [i.memberId, String(i.amount)])) : {},
    percent:
      input?.type === 'PERCENT'
        ? Object.fromEntries(input.items.map((i) => [i.memberId, String(i.basisPoints / 100)]))
        : {},
  });

  const members = view?.activeMembers ?? [];
  const memberOrder = useMemo(() => members.map((m) => m.memberId), [members]);
  const payer = paidBy ?? view?.myMemberId ?? '';
  const total = parseAmount(amountDigits);
  // Chia đều: mặc định tất cả thành viên
  const effectiveSplit =
    split.mode === 'EQUAL' && split.memberIds.length === 0 ? { ...split, memberIds: memberOrder } : split;
  const preview = previewSplits(total, payer, effectiveSplit, memberOrder);

  if (!view) return <LoadingState />;

  const save = () => {
    if (!preview.ok || !title.trim()) return;
    if (original) {
      update.mutate(
        {
          version: original.version,
          title: title.trim(),
          totalAmount: total,
          paidBy: payer,
          expenseDate: original.expenseDate.toDate().toISOString(),
          receiptPath: original.receiptPath,
          note: original.note,
          split: preview.input,
        },
        { onSuccess: () => router.back() },
      );
      return;
    }
    add.mutate(
      {
        title: title.trim(),
        totalAmount: total,
        paidBy: payer,
        expenseDate: new Date().toISOString(),
        split: preview.input,
      },
      { onSuccess: () => router.back() },
    );
  };

  return (
    <Screen>
      <Field
        label="Tên khoản chi"
        icon="receipt"
        placeholder="Ví dụ: Bữa tối cùng nhóm"
        value={title}
        onChangeText={setTitle}
        maxLength={100}
      />
      <Text style={styles.label}>Tổng tiền (đ)</Text>
      <TextInput
        placeholderTextColor="#D8D2FF"
        style={[styles.input, styles.amount]}
        placeholder="0"
        keyboardType="number-pad"
        value={formatDigits(amountDigits)}
        onChangeText={(t) => setAmountDigits(sanitizeAmountInput(t))}
        accessibilityLabel="Tổng tiền"
      />

      <Text style={styles.label}>Người trả</Text>
      <View style={styles.chips}>
        {members.map((m) => (
          <Pressable key={m.memberId} onPress={() => setPaidBy(m.memberId)}>
            <Text style={[styles.chip, payer === m.memberId && styles.chipActive]}>{m.displayName}</Text>
          </Pressable>
        ))}
      </View>

      <Text style={styles.label}>Kiểu chia</Text>
      <View style={styles.chips}>
        {MODES.map((m) => (
          <Pressable key={m.key} onPress={() => setSplit((s) => ({ ...s, mode: m.key }))}>
            <Text style={[styles.chip, split.mode === m.key && styles.chipActive]}>{m.label}</Text>
          </Pressable>
        ))}
      </View>

      {members.map((m) => (
        <View key={m.memberId} style={styles.row}>
          {split.mode === 'EQUAL' ? (
            <Pressable
              style={styles.grow}
              onPress={() => {
                const ids = effectiveSplit.memberIds;
                const memberIds = ids.includes(m.memberId)
                  ? ids.filter((id) => id !== m.memberId)
                  : [...ids, m.memberId];
                if (memberIds.length) setSplit({ ...split, memberIds });
              }}
            >
              <Text style={{ paddingVertical: 12 }}>
                {effectiveSplit.memberIds.includes(m.memberId) ? '✓  ' : '○  '}
                {m.displayName}
              </Text>
            </Pressable>
          ) : (
            <Text style={styles.grow}>{m.displayName}</Text>
          )}
          {split.mode === 'EXACT' ? (
            <TextInput
              style={styles.small}
              keyboardType="number-pad"
              value={formatDigits(split.exact[m.memberId] ?? '')}
              onChangeText={(t) =>
                setSplit((s) => ({ ...s, exact: { ...s.exact, [m.memberId]: sanitizeAmountInput(t) } }))
              }
            />
          ) : null}
          {split.mode === 'PERCENT' ? (
            <TextInput
              style={styles.small}
              keyboardType="decimal-pad"
              value={split.percent[m.memberId] ?? ''}
              onChangeText={(t) => setSplit((s) => ({ ...s, percent: { ...s.percent, [m.memberId]: t } }))}
            />
          ) : null}
          <MoneyText
            amount={preview.ok ? (preview.splits.find((x) => x.memberId === m.memberId)?.owedAmount ?? 0) : 0}
          />
        </View>
      ))}

      {split.mode === 'EXACT' ? (
        <Text style={exactRemaining(total, split.exact) === 0 ? styles.muted : styles.error}>
          Còn lại: <MoneyText amount={exactRemaining(total, split.exact)} />
        </Text>
      ) : null}
      {!preview.ok && preview.reason === 'INVALID_PERCENT' ? (
        <Text style={styles.error}>Phần trăm tối đa 2 số lẻ.</Text>
      ) : null}

      {create.error instanceof ApiError ? <Text style={styles.error}>{create.error.userMessage()}</Text> : null}
      <SavingButton title="Lưu" onPress={save} saving={create.isPending} disabled={!preview.ok || !title.trim()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  input: {
    backgroundColor: 'white',
    color: colors.text,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: space.md,
  },
  amount: {
    backgroundColor: colors.primary,
    color: 'white',
    padding: 20,
    fontSize: 30,
    fontWeight: '700',
    textAlign: 'right',
  },
  label: { fontWeight: '600', color: colors.text, marginTop: space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: {
    backgroundColor: 'white',
    paddingHorizontal: space.md,
    paddingVertical: 12,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipActive: {
    backgroundColor: '#EDE9FF',
    borderColor: colors.primary,
    color: colors.primary,
    fontWeight: '600',
  },
  row: {
    backgroundColor: 'white',
    padding: 10,
    borderRadius: 15,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  grow: { flex: 1 },
  small: {
    width: 110,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    padding: space.xs,
    textAlign: 'right',
  },
  muted: { color: colors.textMuted },
  error: { color: colors.negative },
});
