import { router } from 'expo-router';
import { Text } from 'react-native';
import { useState } from 'react';
import { Screen } from '@/shared/ui/Screen';
import { SavingButton as Button } from '@/shared/ui/SavingButton';
import { Field, ui } from '@/shared/ui/Kit';
import { inviteCodeHint, parseInviteCode } from '@/features/groups/lib/inviteCode';

import { CameraView, useCameraPermissions } from 'expo-camera';
export default function Scan() {
  const [permission, request] = useCameraPermissions(),
    [input, set] = useState(''),
    [scan, open] = useState(false);
  const code = parseInviteCode(input);
  return (
    <Screen>
      <Text style={ui.heading}>Tham gia nhóm</Text>
      {scan && permission?.granted ? (
        <CameraView
          style={{ height: 260 }}
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={({ data }) => {
            open(false);
            set(data);
          }}
        />
      ) : (
        <Button
          variant="secondary"
          title="Quét mã QR"
          onPress={async () => open(permission?.granted || (await request()).granted)}
        />
      )}
      {permission?.granted === false && (
        <Text style={ui.note}>Bạn có thể cấp quyền camera trong cài đặt hoặc nhập mã mời bên dưới.</Text>
      )}
      <Field
        label="Mã mời hoặc liên kết"
        autoCapitalize="none"
        autoCorrect={false}
        value={input}
        onChangeText={set}
      />
      {input && !code ? <Text style={ui.error}>{inviteCodeHint}</Text> : null}
      <Button
        title="Tham gia"
        disabled={!code}
        onPress={() => code && router.replace({ pathname: '/join/[code]', params: { code } })}
      />
    </Screen>
  );
}
