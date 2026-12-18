import { useState } from 'react';
import { Image, Text, View } from 'react-native';
import { pickUploadImage, type UploadImage } from '@/shared/lib/imageUpload';
import { SavingButton } from './SavingButton';
import { ui } from './Kit';

export function ImageField({ title, existing, value, onChange, busy }: {
  title: string;
  existing: boolean;
  value: UploadImage | null | undefined;
  onChange: (file: UploadImage | null) => void;
  busy: boolean;
}) {
  const [error, setError] = useState('');
  const [picking, setPicking] = useState(false);
  const selected = value || (existing && value === undefined);
  const pick = async () => {
    setError('');
    setPicking(true);
    try {
      const image = await pickUploadImage();
      if (image) onChange(image);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không chọn được ảnh.');
    } finally {
      setPicking(false);
    }
  };
  return (
    <View style={{ gap: 8 }}>
      <Text style={ui.label}>{title}</Text>
      {value && <Image source={{ uri: value.uri }} resizeMode="contain" style={{ height: 150 }} />}
      <SavingButton title={selected ? 'Thay ảnh' : 'Chọn ảnh'} variant="secondary" disabled={busy || picking}
        onPress={() => void pick()} allowOffline />
      {!!selected && <SavingButton title="Gỡ ảnh" variant="secondary" disabled={busy || picking}
        onPress={() => onChange(null)} allowOffline />}
      {!!error && <Text style={ui.error}>{error}</Text>}
    </View>
  );
}
