import { limit, orderBy, query } from 'firebase/firestore';
import { useDemo, useUid } from '@/features/auth/AuthProvider';
import { refs } from '@/data/refs';
import { useLiveQuery } from '@/data/realtime';

/** S21 Hộp thư: notification-db/users/{uid}/inbox (kênh dự phòng nếu push không tới) */
export function useInbox(max = 50) {
  const uid = useUid();
  const demo = useDemo();
  const state = useLiveQuery(
    query(refs.inbox(uid), orderBy('createdAt', 'desc'), limit(max)),
    [uid, max],
    demo?.inbox.slice(0, max),
  );
  return { ...state, unreadCount: state.data?.filter((n) => !n.read).length ?? 0 };
}
