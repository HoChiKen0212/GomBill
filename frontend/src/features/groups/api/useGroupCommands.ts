import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ifMatch, unwrap } from '@/data/api';
import type { components } from '@/data/schema';
import { useDemo, useUid } from '@/features/auth/AuthProvider';
import { useIdempotencyKey } from '@/shared/lib/idempotency';

/** S06 Tạo nhóm — lệnh tạo luôn kèm Idempotency-Key */
export function useCreateGroup() {
  const key = useIdempotencyKey();
  return useMutation({
    mutationFn: (name: string) =>
      unwrap(api.POST('/v1/groups', { body: { name }, params: { header: { 'Idempotency-Key': key.current(name) } } })),
    onSuccess: key.reset,
  });
}

/** S08 Tham gia bằng mã mời (QR, link https://gombill.app/join/{code}, hoặc nhập tay) */
export function useJoinGroup() {
  return useMutation({
    mutationFn: (inviteCode: string) => unwrap(api.POST('/v1/groups:join', { body: { inviteCode } })),
  });
}

/** S20 Nhận hồ sơ khách từ link https://gombill.app/claim/{token} */
export function useAcceptClaim() {
  return useMutation({
    mutationFn: (token: string) => unwrap(api.POST('/v1/guest-claims:accept', { body: { token } })),
  });
}

/** S11 Rời nhóm — BE chặn bằng MEMBER_HAS_BALANCE nếu còn số dư (BR-14) */
export function useLeaveGroup(groupId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => unwrap(api.POST('/v1/groups/{groupId}:leave', { params: { path: { groupId } } })),
    onSuccess: () => {
      client.removeQueries({ queryKey: ['group', groupId] });
      void client.invalidateQueries({ queryKey: ['me', 'summary'] });
    },
  });
}

type Schemas = components['schemas'];
const groupPath = '/v1/groups/{groupId}';
const memberPath = '/v1/groups/{groupId}/members/{memberId}';

export function useGroupDetails(groupId: string, enabled = true) {
  const uid = useUid();
  const demo = useDemo();
  return useQuery({
    queryKey: ['group', groupId, uid],
    enabled: !!groupId && enabled && !demo,
    queryFn: ({ signal }) => unwrap(api.GET(groupPath, { params: { path: { groupId } }, signal })),
  });
}

function useRefreshGroup(groupId: string) {
  const client = useQueryClient();
  return () => {
    void client.invalidateQueries({ queryKey: ['group', groupId] });
  };
}

export function useUpdateGroup(groupId: string) {
  const refresh = useRefreshGroup(groupId);
  return useMutation({
    mutationFn: ({ version, ...body }: Schemas['UpdateGroupRequest'] & { version: number }) =>
      unwrap(api.PATCH(groupPath, {
        params: { path: { groupId }, header: { 'If-Match': ifMatch(version) } },
        body,
      })),
    onSuccess: refresh,
  });
}

export function useArchiveGroup(groupId: string) {
  const refresh = useRefreshGroup(groupId);
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => unwrap(api.POST('/v1/groups/{groupId}:archive', { params: { path: { groupId } } })),
    onSuccess: () => {
      refresh();
      void client.invalidateQueries({ queryKey: ['me', 'summary'] });
    },
  });
}

export function useRotateInviteCode(groupId: string) {
  const refresh = useRefreshGroup(groupId);
  return useMutation({
    mutationFn: () =>
      unwrap(api.POST('/v1/groups/{groupId}/invite-code:rotate', { params: { path: { groupId } } })),
    onSuccess: refresh,
  });
}

export function useAddGuest(groupId: string) {
  const refresh = useRefreshGroup(groupId);
  const key = useIdempotencyKey();
  return useMutation({
    mutationFn: (body: Schemas['AddGuestRequest']) =>
      unwrap(api.POST('/v1/groups/{groupId}/guests', {
        params: { path: { groupId }, header: { 'Idempotency-Key': key.current(body.displayName) } },
        body,
      })),
    onSuccess: () => {
      key.reset();
      refresh();
    },
  });
}

export function useUpdateMember(groupId: string, memberId: string) {
  const refresh = useRefreshGroup(groupId);
  return useMutation({
    mutationFn: ({ version, ...body }: Schemas['UpdateMemberRequest'] & { version: number }) =>
      unwrap(api.PATCH(memberPath, {
        params: { path: { groupId, memberId }, header: { 'If-Match': ifMatch(version) } },
        body,
      })),
    onSuccess: refresh,
  });
}

export function useRemoveMember(groupId: string, memberId: string) {
  const refresh = useRefreshGroup(groupId);
  return useMutation({
    mutationFn: () => unwrap(api.DELETE(memberPath, { params: { path: { groupId, memberId } } })),
    onSuccess: refresh,
  });
}

export function useCreateClaimLink(groupId: string, memberId: string) {
  return useMutation({
    mutationFn: () => unwrap(api.POST('/v1/groups/{groupId}/members/{memberId}/claim-links', {
      params: { path: { groupId, memberId } },
    })),
    gcTime: 0,
  });
}
