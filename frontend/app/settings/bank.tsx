import { router } from 'expo-router';
import { Text } from 'react-native';
import { useState } from 'react';
import { PaymentAccountInput } from '@gombill/contracts';
import { useAuth } from '@/features/auth/AuthProvider';
import { Screen } from '@/shared/ui/Screen';
import { SavingButton as Button } from '@/shared/ui/SavingButton';
import { Field, Row, ui } from '@/shared/ui/Kit';
import { LoadingState } from '@/shared/ui/States';
import { useBanks, useDeletePaymentAccount, usePutPaymentAccount } from '@/features/profile/api/usePaymentAccount';
import { confirmAction } from '@/shared/ui/confirmAction';
import { latestMutationError } from '@/shared/lib/errors';
import { RequestError } from '@/shared/ui/RequestError';
import { useMe } from '@/features/profile/realtime/useMe';

export default function Bank() {
  const { state, needsBankSetup, finishBankSetup, bootstrapError, retryBootstrap } = useAuth();
  const banks = useBanks(),
    remove = useDeletePaymentAccount(),
    save = usePutPaymentAccount(),
    me = useMe();
  const [bin, choose] = useState<string>(),
    [query, search] = useState(''),
    [number, setNumber] = useState<string>(),
    [name, setName] = useState<string>();
  const old = me.data?.paymentAccount,
    bankBin = bin ?? old?.bankBin,
    accountName = name ?? old?.accountName ?? '',
    accountNumber = number ?? old?.accountNumber ?? '';
  const account = PaymentAccountInput.safeParse({ bankBin, accountNumber, accountName });
  const invalidNumber = !!accountNumber && !account.success &&
    account.error.issues.some(issue => issue.path[0] === 'accountNumber');
  const ready = !needsBankSetup || (state.status === 'signed-in' && state.bootstrapped);
  const done = needsBankSetup ? finishBankSetup : () => router.back();
  if (me.loading && !needsBankSetup) return <LoadingState />;
  return (
    <Screen>
      <Text style={ui.heading}>Nhận tiền qua VietQR</Text>
      {needsBankSetup && (
        <>
          <Text style={ui.note}>Thêm tài khoản để bạn bè quét mã trả tiền cho bạn. Bạn cũng có thể thêm sau trong Cài đặt.</Text>
          <Button title="Để sau" variant="secondary" allowOffline disabled={save.isPending} onPress={finishBankSetup} />
        </>
      )}
      {bin !== '' ? (
        <Row
          title={banks.data?.items.find((x) => x.bin === bankBin)?.shortName ?? old?.bankShortName ?? bankBin ?? 'Chọn ngân hàng'}
          detail={bankBin ? 'Chạm để đổi ngân hàng' : 'Tìm theo tên ngân hàng'}
          onPress={() => choose('')}
        />
      ) : (
        <>
          <Field label="Tìm ngân hàng" value={query} onChangeText={search} />
          {banks.isLoading ? (
            <LoadingState />
          ) : banks.isError ? (
            <Row title="Tải lại ngân hàng" onPress={() => void banks.refetch()} />
          ) : (
            banks.data?.items
              .filter((x) => (x.shortName + ' ' + x.name).toLowerCase().includes(query.toLowerCase()))
              .map((x) => <Row key={x.bin} title={x.shortName} detail={x.name} onPress={() => choose(x.bin)} />)
          )}
        </>
      )}
      <Field
        label="Số tài khoản"
        autoCapitalize="none"
        autoCorrect={false}
        value={accountNumber}
        onChangeText={setNumber}
      />
      <Text style={invalidNumber ? ui.error : ui.note}>Nhập từ 4 đến 30 ký tự, chỉ gồm chữ cái A–Z, a–z hoặc số 0–9.</Text>
      <Field
        label="Tên chủ tài khoản"
        autoCapitalize="characters"
        maxLength={100}
        value={accountName}
        onChangeText={setName}
      />
      {!ready && (
        bootstrapError ? (
          <>
            <RequestError error={bootstrapError} fallback="Không khởi tạo được hồ sơ. Vui lòng thử lại." />
            <Button title="Thử lại" variant="secondary" disabled={save.isPending} onPress={retryBootstrap} />
          </>
        ) : (
          <Text style={ui.note}>Đang khởi tạo hồ sơ. Bạn có thể lưu khi hồ sơ sẵn sàng.</Text>
        )
      )}
      <RequestError error={latestMutationError(save, remove)} />
      <Button
        title="Lưu tài khoản"
        saving={save.isPending}
        disabled={!ready || !account.success || remove.isPending}
        onPress={() => {
          if (ready && account.success) save.mutate(account.data, { onSuccess: done });
        }}
      />
      {old && !needsBankSetup && <Button title="Gỡ tài khoản nhận tiền" variant="secondary"
        saving={remove.isPending} disabled={save.isPending}
        onPress={() => confirmAction('Gỡ tài khoản nhận tiền?', 'Bạn sẽ không nhận được tiền qua VietQR trên GomBill cho đến khi thêm lại tài khoản.',
          'Gỡ tài khoản', () => remove.mutate(undefined, { onSuccess: () => router.back() }))} />}
    </Screen>
  );
}
