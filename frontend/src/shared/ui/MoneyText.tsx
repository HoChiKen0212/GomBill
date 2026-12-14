import { Text, type TextStyle } from 'react-native';
import { balanceTone, formatVnd } from '@/shared/lib/money';
import { colors } from './theme';

/**
 * Hiển thị tiền + màu ngữ nghĩa + nhãn trợ năng (FE-03 mục 4).
 * `signed`: tô màu theo dấu (số dư); mặc định chỉ định dạng.
 */
export function MoneyText({ amount, signed = false, style }: { amount: number; signed?: boolean; style?: TextStyle }) {
  const tone = signed ? balanceTone(amount) : 'neutral';
  const color = tone === 'positive' ? colors.positive : tone === 'negative' ? colors.negative : colors.text;
  const text = formatVnd(Math.abs(amount));
  return (
    <Text style={[{ color, fontVariant: ['tabular-nums'] }, style]} accessibilityLabel={`${Math.abs(amount)} đồng`}>
      {signed && amount < 0 ? `-${text}` : text}
    </Text>
  );
}
