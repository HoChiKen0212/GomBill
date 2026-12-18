import { randomUUID } from 'expo-crypto';
import { useCallback, useRef } from 'react';

/**
 * Idempotency-Key cho lệnh tạo (docs/03): sinh MỘT lần khi người dùng bấm,
 * dùng lại nguyên key khi thử lại (mạng chập chờn), chỉ đổi key khi thành công
 * hoặc khi người dùng sửa nội dung form.
 */
export function useIdempotencyKey() {
  const key = useRef<{ input?: string; value: string } | null>(null);
  const current = useCallback((input?: string) => {
    if (!key.current || key.current.input !== input) key.current = { input, value: randomUUID() };
    return key.current.value;
  }, []);
  const reset = useCallback(() => {
    key.current = null;
  }, []);
  return { current, reset };
}
