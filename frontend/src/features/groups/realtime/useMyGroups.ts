import { query, where } from 'firebase/firestore';
import { useDemo, useUid } from '@/features/auth/AuthProvider';
import { refs } from '@/data/refs';
import { useLiveQuery } from '@/data/realtime';

/** S05 Dashboard: nhóm của tôi (group-db, `memberUids array-contains uid`). Nhóm lưu trữ xếp cuối. */
export function useMyGroups() {
  const uid = useUid();
  const demo = useDemo();
  const state = useLiveQuery(query(refs.groups(), where('memberUids', 'array-contains', uid)), [uid], demo?.groups);
  const data = state.data
    ?.slice()
    .sort((a, b) => Number(a.status === 'ARCHIVED') - Number(b.status === 'ARCHIVED') || b.updatedAt.toMillis() - a.updatedAt.toMillis());
  return { ...state, data };
}
