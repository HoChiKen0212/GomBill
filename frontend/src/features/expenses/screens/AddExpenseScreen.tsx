import { Tap as Pressable } from '@/shared/ui/Motion';
import { ImageField } from '@/shared/ui/ImageField';
import { imageMessages } from '@/i18n/vi';
import { RequestError } from '@/shared/ui/RequestError';
import type { UploadImage } from '@/shared/lib/imageUpload';
import { Field } from '@/shared/ui/Kit';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import type { ExpenseDoc, WithId } from '@/data/models';
import { useCreateExpense, usePreviewExpense, useUpdateExpense, useUploadReceipt } from '../api/useExpenseCommands';
import { ExpenseDateField } from '../components/ExpenseDateField';
import { exactRemaining, previewSplits, type SplitFormState, type SplitMode } from '../lib/preview';
import { useGroup } from '@/features/groups/realtime/useGroup';
import { formatDigits, parseAmount, sanitizeAmountInput } from '@/shared/lib/money';
import { MoneyText } from '@/shared/ui/MoneyText';
import { SavingButton } from '@/shared/ui/SavingButton';
import { Screen } from '@/shared/ui/Screen';
import { ErrorState, LoadingState } from '@/shared/ui/States';
import { colors, radius, space } from '@/shared/ui/theme';

const MODES: { key: SplitMode; label: string }[] = [
  { key: 'EQUAL', label: 'Chia đều' },
  { key: 'EXACT', label: 'Số tiền cụ thể' },
  { key: 'PERCENT', label: 'Theo %' },
];

export function AddExpenseScreen({ initial }: { initial?: WithId<ExpenseDoc> }) {
  const [original] = useState(initial);
  const input = original?.splitInput;
  const { groupId } = useLocalSearchParams<{ groupId: string }>();
  const { view, loading } = useGroup(groupId);
  const upload = useUploadReceipt(groupId);
  const check = usePreviewExpense(groupId);
  const [receipt, setReceipt] = useState<UploadImage | null>();
  const [picking, setPicking] = useState(false);
  const [expenseDate, setExpenseDate] = useState(() => original?.expenseDate.toDate() ?? new Date());
  const [note, setNote] = useState(original?.note ?? '');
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
  const effectiveSplit =
    split.mode === 'EQUAL' && split.memberIds.length === 0 ? { ...split, memberIds: memberOrder } : split;
  const preview = previewSplits(total, payer, effectiveSplit, memberOrder);
  const checkInput = preview.ok ? { totalAmount: total, paidBy: payer, split: preview.input } : null;
  const checked = checkInput && JSON.stringify(checkInput) === JSON.stringify(check.variables);
  const matches = preview.ok && check.data && preview.splits.length === check.data.splits.length &&
    preview.splits.every((part) => check.data.splits.some(
      (s) => s.memberId === part.memberId && s.owedAmount === part.owedAmount,
    ));

  if (loading) return <LoadingState />;
  if (!view || view.readOnly) return <ErrorState message="Không thể chỉnh sửa khoản chi của nhóm này." />;

  const validText = !!title.trim() && title.trim().length <= 100 && note.length <= 500;
  const save = () => {
    if (!preview.ok || !validText) return;
    const submit = (receiptPath: string | null) => {
      const body = {
        title: title.trim(),
        totalAmount: total,
        paidBy: payer,
        expenseDate: expenseDate.toISOString(),
        receiptPath,
        note: note.trim() || null,
        split: preview.input,
      };
      const onSuccess = () => router.back();
      if (original) update.mutate({ ...body, version: original.version }, { onSuccess });
      else add.mutate(body, { onSuccess });
    };
    if (receipt) {
      if (upload.isSuccess && receipt === upload.variables) submit(upload.data);
      else upload.mutate(receipt, { onSuccess: (path) => submit(path) });
    } else submit(receipt === null ? null : original?.receiptPath ?? null);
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

      <ExpenseDateField value={expenseDate} onChange={setExpenseDate} />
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

      {checkInput && (
        <SavingButton title="Đối chiếu phần chia" variant="secondary" icon="check"
          saving={check.isPending} busyLabel="Đang kiểm tra…" disabled={create.isPending || upload.isPending}
          onPress={() => check.mutate(checkInput)} />
      )}
      {checked && <RequestError error={check.error} fallback="Không kiểm tra được phần chia." />}
      {checked && check.data && (
        <Text style={matches ? styles.muted : styles.error}>
          {matches ? 'Phần chia đã khớp với máy chủ.' : 'Phần chia đã thay đổi. Hãy kiểm tra lại các thành viên.'}
        </Text>
      )}
      <Field label="Ghi chú" placeholder="Không bắt buộc" value={note} onChangeText={setNote}
        multiline maxLength={500} style={{ paddingVertical: 12 }}
        trailing={<Text style={styles.muted}>{note.length}/500</Text>} />
      <ImageField title={imageMessages.receipt} existing={!!original?.receiptPath} value={receipt} onPickingChange={setPicking}
        onChange={(image) => { upload.reset(); setReceipt(image); }} busy={create.isPending || upload.isPending} />
      <RequestError error={upload.error} fallback="Không tải được hóa đơn. Hãy thử lại." />
      <RequestError error={create.error} fallback="Không thể lưu khoản chi. Vui lòng thử lại." />
      <SavingButton title="Lưu" onPress={save} saving={create.isPending || upload.isPending}
        disabled={picking || !preview.ok || !validText || check.isPending || !!(checked && check.data && !matches)} />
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
