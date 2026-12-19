import { useMemo } from 'react';
import { useDemo, useUid } from '@/features/auth/AuthProvider';
import { refs } from '@/data/refs';
import { useLiveDoc } from '@/data/realtime';
import type { GroupDoc, MemberDoc, WithId } from '@/data/models';

export interface GroupView {
  group: WithId<GroupDoc>;
  /** memberId của tôi = key trong `members` có `userId == uid` (FE-01 mục 3.1) */
  myMemberId: string | null;
  isAdmin: boolean;
  isOnlyAdmin: boolean;
  mustTransferBeforeLeaving: boolean;
  isArchived: boolean;
  readOnly: boolean;
  /** Thành viên còn trong nhóm, theo thứ tự `order` (khớp thứ tự chia dư ở BE) */
  activeMembers: (MemberDoc & { memberId: string })[];
  memberName: (memberId: string) => string;
}

export function deriveGroupView(group: WithId<GroupDoc>, uid: string, preview = false): GroupView {
  const entries = Object.entries(group.members);
  const myMemberId = entries.find(([, m]) => m.userId === uid && m.status === 'ACTIVE')?.[0] ?? null;
  const activeMembers = entries
    .filter(([, m]) => m.status !== 'REMOVED')
    .map(([memberId, m]) => ({ ...m, memberId }))
    .sort((a, b) => a.order - b.order);
  const isAdmin = myMemberId !== null && group.members[myMemberId]?.role === 'ADMIN';
  const otherUsers = activeMembers.filter(
    (m) => m.memberId !== myMemberId && m.status === 'ACTIVE' && !!m.userId,
  );
  const isOnlyAdmin = isAdmin && !otherUsers.some((m) => m.role === 'ADMIN');
  return {
    group,
    myMemberId,
    isAdmin,
    isOnlyAdmin,
    mustTransferBeforeLeaving: isOnlyAdmin && otherUsers.length > 0,
    isArchived: group.status === 'ARCHIVED',
    readOnly: preview || group.status === 'ARCHIVED',
    activeMembers,
    memberName: (memberId) => group.members[memberId]?.displayName ?? 'Thành viên đã rời',
  };
}

/** group-db/groups/{groupId} — header nhóm, danh sách thành viên, tra tên theo memberId */
export function useGroup(groupId: string) {
  const uid = useUid();
  const demo = useDemo();
  const state = useLiveDoc(refs.group(groupId), [groupId], demo ? demo.find(groupId)?.group ?? null : undefined);
  const view = useMemo(
    () => (state.data ? deriveGroupView(state.data, uid, !!demo) : undefined),
    [state.data, uid, demo],
  );
  return { ...state, view };
}
