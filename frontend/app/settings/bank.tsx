import { router } from 'expo-router';
import { Text } from 'react-native';
import { useState } from 'react';
import { Screen } from '@/shared/ui/Screen';
import { SavingButton as Button } from '@/shared/ui/SavingButton';
import { Field, Row, ui } from '@/shared/ui/Kit';
import { LoadingState } from '@/shared/ui/States';
import { useBanks, usePutPaymentAccount } from '@/features/profile/api/usePaymentAccount';
import { useMe } from '@/features/profile/realtime/useMe';
export default function Bank() {
  const banks = useBanks(),
    save = usePutPaymentAccount(),
    me = useMe();
  const [bin, choose] = useState<string>(),
    [query, search] = useState(''),
    [number, setNumber] = useState<string>(),
    [name, setName] = useState<string>();
  const old = me.data?.paymentAccount,
    bankBin = bin ?? old?.bankBin,
    accountName = (name ?? old?.accountName ?? '').trim(),
    accountNumber = number ?? old?.accountNumber ?? '';
  if (me.loading) return <LoadingState />;
  return (
    <Screen>
      <Text style={ui.heading}>Nhận tiền qua VietQR</Text>
      {bankBin ? (
        <Row
          title={banks.data?.items.find((x) => x.bin === bankBin)?.shortName ?? old?.bankShortName ?? bankBin}
          detail="Chạm để đổi ngân hàng"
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
              .filter(
                (x) =>
                  x.transferSupported && (x.shortName + ' ' + x.name).toLowerCase().includes(query.toLowerCase()),
              )
              .map((x) => <Row key={x.bin} title={x.shortName} detail={x.name} onPress={() => choose(x.bin)} />)
          )}
        </>
      )}
      <Field
        label="Số tài khoản"
        keyboardType="number-pad"
        value={accountNumber}
        onChangeText={(v) => setNumber(v.replace(/\D/g, ''))}
      />
      <Field
        label="Tên chủ tài khoản"
        autoCapitalize="characters"
        value={name ?? old?.accountName ?? ''}
        onChangeText={setName}
      />
      {save.isError && <Text style={ui.error}>Không lưu được. Kiểm tra lại thông tin tài khoản.</Text>}
      <Button
        title="Lưu tài khoản"
        saving={save.isPending}
        disabled={!bankBin || !accountNumber || !accountName}
        onPress={() =>
          bankBin && save.mutate({ bankBin, accountNumber, accountName }, { onSuccess: () => router.back() })
        }
      />
    </Screen>
  );
}
