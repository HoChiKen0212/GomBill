import { useMutation } from '@tanstack/react-query';
import { api, unwrap } from '@/data/api';
import { useIdempotencyKey } from '@/shared/lib/idempotency';

/** S06 Tạo nhóm — lệnh tạo luôn kèm Idempotency-Key */
export function useCreateGroup() {
  const key = useIdempotencyKey();
  return useMutation({
    mutationFn: (name: string) =>
      unwrap(api.POST('/v1/groups', { body: { name }, params: { header: { 'Idempotency-Key': key.current() } } })),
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
  return useMutation({
    mutationFn: () => unwrap(api.POST('/v1/groups/{groupId}:leave', { params: { path: { groupId } } })),
  });
}
