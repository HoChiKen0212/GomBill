import { Text } from 'react-native';
import { ApiError } from '@/shared/lib/errors';
import { ui } from './Kit';

export function RequestError({ error, fallback = 'Không thể lưu thay đổi. Vui lòng thử lại.' }: {
  error: unknown;
  fallback?: string;
}) {
  if (!error) return null;
  return (
    <Text accessibilityRole="alert" style={ui.error}>
      {error instanceof ApiError ? error.userMessage() : fallback}
    </Text>
  );
}
