import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { Alert, Image, StyleSheet, Text, View } from 'react-native';
import { useCreateSettlement, usePaymentQr } from '../api/useSettlementCommands';
import { useGroup } from '@/features/groups/realtime/useGroup';
import { ApiError } from '@/shared/lib/errors';
import { MoneyText } from '@/shared/ui/MoneyText';
import { SavingButton } from '@/shared/ui/SavingButton';
import { Screen } from '@/shared/ui/Screen';
import { ErrorState, LoadingState } from '@/shared/ui/States';
import { colors, space } from '@/shared/ui/theme';

/**
 * S14 Modal VietQR (SRS):
 * GET payment-qr → hiện QR + thông tin người nhận → "Tôi đã chuyển khoản" → POST settlements { paymentToken }.
 * PAYEE_NO_BANK_ACCOUNT → chuyển sang S15 Ghi nhận tiền mặt.
 * TODO(FE): nút sao chép nội dung CK, Lưu/Chia sẻ QR (expo-sharing), ConfirmSheet trước khi gửi.
 */
export function PaymentQrScreen() {
  const { groupId, toMemberId, amount } = useLocalSearchParams<{
    groupId: string;
    toMemberId: string;
    amount: string;
  }>();
  const { view } = useGroup(groupId);
  const qr = usePaymentQr(groupId, toMemberId, Number(amount));
  const create = useCreateSettlement(groupId);
  const qrError = qr.error instanceof ApiError ? qr.error : null;

  useEffect(() => {
    if (qrError?.code === 'PAYEE_NO_BANK_ACCOUNT') {
      router.replace({ pathname: '/groups/[groupId]/record-payment', params: { groupId, toMemberId, amount } });
    }
  }, [qrError, groupId, toMemberId, amount]);

  if (qr.isLoading) return <LoadingState />;
  if (qrError || !qr.data)
    return (
      <ErrorState
        message={qrError?.userMessage({ name: view?.memberName(toMemberId) ?? '' }) ?? ''}
        onRetry={() => qr.refetch()}
      />
    );

  const data = qr.data;
  return (
    <Screen>
      <Image source={{ uri: data.qrImageUrl }} style={styles.qr} accessibilityLabel="Mã VietQR" />
      <View style={styles.info}>
        <Text style={styles.name}>{data.accountName}</Text>
        <Text style={styles.muted}>
          {data.bankShortName} · {data.accountNumberMasked}
        </Text>
        <MoneyText amount={data.amount} style={styles.amount} />
        <Text style={styles.muted}>Nội dung: {data.addInfo}</Text>
      </View>
      {create.error instanceof ApiError ? <Text style={styles.error}>{create.error.userMessage()}</Text> : null}
      <SavingButton
        title="Tôi đã chuyển khoản"
        saving={create.isPending}
        onPress={() =>
          Alert.alert('Bạn đã chuyển khoản?', 'GomBill sẽ gửi yêu cầu xác nhận đến người nhận.', [
            { text: 'Quay lại', style: 'cancel' },
            {
              text: 'Đã chuyển',
              onPress: () => create.mutate(data.paymentToken, { onSuccess: () => router.back() }),
            },
          ])
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  qr: { width: '100%', aspectRatio: 1 },
  info: { backgroundColor: 'white', padding: 17, borderRadius: 22, alignItems: 'center', gap: space.xs },
  name: { fontSize: 18, fontWeight: '700', color: colors.text },
  amount: { fontSize: 24, fontWeight: '700' },
  muted: { color: colors.textMuted },
  error: { color: colors.negative, textAlign: 'center' },
});
