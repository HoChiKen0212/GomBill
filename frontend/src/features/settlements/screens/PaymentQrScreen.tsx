import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Image, StyleSheet, Text, View } from 'react-native';
import { useCreateSettlement, usePaymentQr, useUploadSettlementProof } from '../api/useSettlementCommands';
import { useGroup } from '@/features/groups/realtime/useGroup';
import { ApiError } from '@/shared/lib/errors';
import type { UploadImage } from '@/shared/lib/imageUpload';
import { ImageField } from '@/shared/ui/ImageField';
import { imageMessages } from '@/i18n/vi';
import { RequestError } from '@/shared/ui/RequestError';
import { MoneyText } from '@/shared/ui/MoneyText';
import { SavingButton } from '@/shared/ui/SavingButton';
import { Screen } from '@/shared/ui/Screen';
import { ErrorState, LoadingState } from '@/shared/ui/States';
import { colors, space } from '@/shared/ui/theme';

// TODO(FE): sao chép nội dung chuyển khoản, lưu và chia sẻ mã QR.
export function PaymentQrScreen() {
  const { groupId, toMemberId, amount } = useLocalSearchParams<{
    groupId: string;
    toMemberId: string;
    amount: string;
  }>();
  const { view } = useGroup(groupId);
  const qr = usePaymentQr(groupId, toMemberId, Number(amount));
  const create = useCreateSettlement(groupId);
  const upload = useUploadSettlementProof(groupId);
  const [proof, setProof] = useState<UploadImage | null>(null);
  const [picking, setPicking] = useState(false);
  const busy = upload.isPending || create.isPending;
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
  const submit = () => {
    const paymentToken = data.paymentToken;
    const done = { onSuccess: () => router.back() };
    if (!proof) return create.mutate(paymentToken, done);
    const sendWithProof = (proofPath: string) => create.mutate({ paymentToken, proofPath }, done);
    if (upload.isSuccess && upload.variables === proof) return sendWithProof(upload.data);
    upload.mutate(proof, { onSuccess: sendWithProof });
  };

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
      <ImageField
        title={imageMessages.proof}
        onPickingChange={setPicking}
        existing={false}
        value={proof}
        busy={busy}
        onChange={(file) => {
          upload.reset();
          create.reset();
          setProof(file);
        }}
      />
      <Text style={styles.muted}>Chỉ bạn, người nhận và quản trị viên nhóm xem được ảnh.</Text>
      <RequestError error={upload.error} fallback="Không tải được ảnh. Hãy thử lại hoặc gỡ ảnh để gửi." />
      <RequestError error={create.error} fallback="Không gửi được yêu cầu xác nhận. Hãy thử lại." />
      <SavingButton
        title="Tôi đã chuyển khoản"
        disabled={picking}
        saving={busy}
        busyLabel={upload.isPending ? 'Đang tải ảnh lên…' : 'Đang gửi…'}
        onPress={() =>
          Alert.alert('Bạn đã chuyển khoản?', 'GomBill sẽ gửi yêu cầu xác nhận đến người nhận.', [
            { text: 'Quay lại', style: 'cancel' },
            {
              text: 'Đã chuyển',
              onPress: submit,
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
});
