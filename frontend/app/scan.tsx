import { PlaceholderScreen } from '@/shared/ui/PlaceholderScreen';

export default function Route() {
  return (
    <PlaceholderScreen
      code="S07 · US-03"
      title="Quét QR / nhập mã"
      reads={['expo-camera']}
      writes={[]}
      hooks={['Quét được https://gombill.app/join/{code} → mở /join/{code}']}
    />
  );
}
