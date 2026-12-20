import { useRef, useState } from 'react';
import { Image, Modal, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { imageMessages as msg } from '@/i18n/vi';
import { dragCorner, rotateCrop } from '@/shared/lib/imageCrop';
import type { Crop, ImageEdit, UploadImage } from '@/shared/lib/imageUpload';
import { SavingButton } from './SavingButton';
import { colors } from './theme';

export function ImageEditor({ image, onApply, onCancel }: {
  image: UploadImage;
  onApply: (edit: ImageEdit) => void;
  onCancel: () => void;
}) {
  const full = { originX: 0, originY: 0, width: image.width, height: image.height };
  const [rotation, setRotation] = useState(0);
  const [crop, setCrop] = useState(full);
  const [area, setArea] = useState({ width: 0, height: 0 });
  const drag = useRef<{ x: number; y: number; crop: Crop } | null>(null);
  const width = rotation % 180 ? image.height : image.width;
  const height = rotation % 180 ? image.width : image.height;
  const scale = Math.min((area.width - 44) / width, (area.height - 44) / height);
  const x = crop.originX * scale;
  const y = crop.originY * scale;
  const w = crop.width * scale;
  const h = crop.height * scale;

  const handle = (start: boolean) => (
    <View
      style={[styles.handle, { left: x + (start ? 0 : w), top: y + (start ? 0 : h) }]}
      onStartShouldSetResponder={() => true}
      onResponderGrant={({ nativeEvent: e }) => { drag.current = { x: e.pageX, y: e.pageY, crop }; }}
      onResponderMove={({ nativeEvent: e }) => {
        const from = drag.current;
        if (!from) return;
        const dx = Math.round((e.pageX - from.x) / scale);
        const dy = Math.round((e.pageY - from.y) / scale);
        setCrop(dragCorner(from.crop, start, dx, dy, width, height, Math.ceil(48 / scale)));
      }}
    >
      <View style={styles.knob} />
    </View>
  );

  return (
    <Modal visible animationType="slide" onRequestClose={onCancel}>
      <SafeAreaView style={styles.root}>
        <Text style={styles.title}>{msg.edit}</Text>
        <Text style={styles.hint}>{msg.cropHint}</Text>
        <View style={styles.stage} onLayout={({ nativeEvent: { layout } }) => setArea(layout)}>
          {scale > 0 && (
            <View style={{ width: width * scale + 44, height: height * scale + 44, padding: 22 }}>
              <View pointerEvents="none" style={{ width: width * scale, height: height * scale }}>
                <Image source={{ uri: image.uri }} resizeMode="stretch" style={{
                  position: 'absolute', width: image.width * scale, height: image.height * scale,
                  left: (width - image.width) * scale / 2, top: (height - image.height) * scale / 2,
                  transform: [{ rotate: rotation + 'deg' }],
                }} />
                <View style={[StyleSheet.absoluteFill, {
                  borderColor: 'rgba(0,0,0,0.6)', borderLeftWidth: x, borderTopWidth: y,
                  borderRightWidth: (width - crop.originX - crop.width) * scale,
                  borderBottomWidth: (height - crop.originY - crop.height) * scale,
                }]} />
                <View style={[styles.frame, { left: x, top: y, width: w, height: h }]} />
              </View>
              {handle(true)}
              {handle(false)}
            </View>
          )}
        </View>
        <View style={styles.row}>
          <View style={styles.cell}>
            <SavingButton allowOffline variant="secondary" title={msg.rotate} onPress={() => {
              setCrop(rotateCrop(crop, height));
              setRotation((rotation + 90) % 360);
            }} />
          </View>
          <View style={styles.cell}>
            <SavingButton allowOffline variant="secondary" title={msg.reset} onPress={() => { setCrop(full); setRotation(0); }} />
          </View>
        </View>
        <View style={styles.row}>
          <View style={styles.cell}><SavingButton allowOffline variant="secondary" title={msg.cancel} onPress={onCancel} /></View>
          <View style={styles.cell}>
            <SavingButton allowOffline title={msg.apply} onPress={() => onApply({ rotation, crop })} />
          </View>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.text, padding: 20, gap: 12 },
  title: { color: 'white', fontWeight: '700', fontSize: 22 },
  hint: { color: colors.lavender, fontSize: 15 },
  stage: { flex: 1, alignItems: 'center', justifyContent: 'center', marginVertical: 12 },
  frame: { position: 'absolute', borderWidth: 2, borderColor: 'white' },
  handle: { position: 'absolute', width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  knob: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: 'white', backgroundColor: colors.primary },
  row: { flexDirection: 'row', gap: 10 },
  cell: { flex: 1 },
});
