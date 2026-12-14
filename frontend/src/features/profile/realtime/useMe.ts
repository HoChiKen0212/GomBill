import { useUid } from '@/features/auth/AuthProvider';
import { refs } from '@/data/refs';
import { useLiveDoc } from '@/data/realtime';

/** identity-db/users/{uid} — mở suốt phiên đăng nhập. `paymentAccount == null` → hiện banner/bank setup. */
export function useMe() {
  const uid = useUid();
  return useLiveDoc(refs.user(uid), [uid]);
}
