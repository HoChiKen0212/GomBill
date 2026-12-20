import { useRef, useState, type ReactNode } from 'react';
import { Image, Linking, Text, View } from 'react-native';
import { imageMessages as msg } from '@/i18n/vi';
import { ImageError, pickUploadImage, prepareImage, type UploadImage } from '@/shared/lib/imageUpload';
import { ImageEditor } from './ImageEditor';
import { SavingButton } from './SavingButton';
import { ui } from './Kit';

export function ImageField({ title, existing, value, onChange, busy, onPickingChange, preview }: {
  title: string;
  existing: boolean;
  value: UploadImage | null | undefined;
  onChange: (file: UploadImage | null) => void;
  busy: boolean;
  onPickingChange: (busy: boolean) => void;
  preview?: ReactNode;
}) {
  const [error, setError] = useState<ImageError['reason'] | 'pickFailed' | 'settingsFailed'>();
  const [editing, setEditing] = useState(false);
  const [picking, setPicking] = useState(false);
  const locked = useRef(false);
  const selected = value || (existing && value === undefined);
  const run = async (action: () => Promise<UploadImage | null>) => {
    if (busy || locked.current) return;
    locked.current = true;
    setError(undefined);
    setPicking(true);
    onPickingChange(true);
    try {
      const image = await action();
      if (image) onChange(image);
    } catch (e) {
      setError(e instanceof ImageError ? e.reason : 'pickFailed');
    } finally {
      locked.current = false;
      setPicking(false);
      onPickingChange(false);
    }
  };
  const button = { variant: 'secondary', disabled: busy || picking, allowOffline: true } as const;
  return (
    <View style={{ gap: 8 }}>
      <Text style={ui.label}>{title}</Text>
      {value ? (
        <Image source={{ uri: value.uri }} accessibilityLabel={title} resizeMode="contain" style={{ height: 150 }} />
      ) : selected && preview ? <View style={{ alignItems: 'center' }}>{preview}</View> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <View style={{ flexGrow: 1, flexBasis: 138 }}>
          <SavingButton {...button} title={msg.camera} icon="camera" onPress={() => void run(() => pickUploadImage('camera'))} />
        </View>
        <View style={{ flexGrow: 1, flexBasis: 196 }}>
          <SavingButton {...button} title={msg.library} icon="photo" onPress={() => void run(() => pickUploadImage('library'))} />
        </View>
      </View>
      {picking && <Text accessibilityLiveRegion="polite" style={ui.label}>{msg.processing}</Text>}
      {error && <Text accessibilityRole="alert" style={ui.error}>{msg[error]}</Text>}
      {error === 'cameraDenied' && (
        <SavingButton {...button} title={msg.settings}
          onPress={() => void Linking.openSettings().catch(() => setError('settingsFailed'))} />
      )}
      {!!selected && (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {value && <View style={{ flex: 1 }}>
            <SavingButton {...button} title={msg.edit} onPress={() => setEditing(true)} />
          </View>}
          <View style={{ flex: 1 }}>
            <SavingButton {...button} title={msg.remove} onPress={() => { setError(undefined); onChange(null); }} />
          </View>
        </View>
      )}
      {editing && value && (
        <ImageEditor image={value} onCancel={() => setEditing(false)} onApply={(edit) => {
          setEditing(false);
          void run(() => prepareImage(value.uri, edit));
        }} />
      )}
    </View>
  );
}
