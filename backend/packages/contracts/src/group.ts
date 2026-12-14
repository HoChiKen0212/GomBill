import { z } from 'zod';
import { Id, IsoDateTime, Version } from './common.js';

export const MemberRole = z.enum(['ADMIN', 'MEMBER']);
export type MemberRole = z.infer<typeof MemberRole>;
/** REMOVED: đã rời/bị xóa — vẫn giữ để lịch sử khoản chi tra được tên. */
export const MemberStatus = z.enum(['ACTIVE', 'GUEST', 'REMOVED']);
export type MemberStatus = z.infer<typeof MemberStatus>;

export const DisplayName = z.string().trim().min(1).max(50);

export const Member = z.object({
  displayName: z.string(),
  userId: z.string().nullable(),
  role: MemberRole,
  status: MemberStatus,
  joinedAt: IsoDateTime,
  order: z.int().min(0),
});
export type Member = z.infer<typeof Member>;

export const GroupStatus = z.enum(['ACTIVE', 'ARCHIVED']);

export const Group = z.object({
  groupId: Id,
  name: z.string(),
  status: GroupStatus,
  createdBy: z.string(),
  memberUids: z.array(z.string()),
  members: z.record(z.string(), Member),
  /** Chỉ trả về cho Admin */
  inviteCode: z.string().optional(),
  inviteDeepLink: z.string().optional(),
  version: Version,
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
});
export type Group = z.infer<typeof Group>;

export const GroupName = z.string().trim().min(1).max(80);

export const CreateGroupRequest = z.object({ name: GroupName });
export type CreateGroupRequest = z.infer<typeof CreateGroupRequest>;

export const UpdateGroupRequest = z.object({ name: GroupName });
export type UpdateGroupRequest = z.infer<typeof UpdateGroupRequest>;

export const InviteCode = z
  .string()
  .trim()
  .transform((s) => s.toUpperCase())
  .pipe(z.string().regex(/^[0-9A-Z]{6}$/, 'Mã mời gồm 6 ký tự'));

export const JoinGroupRequest = z.object({ inviteCode: InviteCode });
export type JoinGroupRequest = z.infer<typeof JoinGroupRequest>;

export const InviteCodeResponse = z.object({ inviteCode: z.string(), inviteDeepLink: z.string() });
export type InviteCodeResponse = z.infer<typeof InviteCodeResponse>;

export const AddGuestRequest = z.object({ displayName: DisplayName });
export type AddGuestRequest = z.infer<typeof AddGuestRequest>;

export const UpdateMemberRequest = z
  .object({ displayName: DisplayName.optional(), role: MemberRole.optional() })
  .refine((v) => v.displayName !== undefined || v.role !== undefined, { message: 'Cần displayName hoặc role' });
export type UpdateMemberRequest = z.infer<typeof UpdateMemberRequest>;

export const ClaimLinkResponse = z.object({
  claimLink: z.string(),
  token: z.string(),
  expiresAt: IsoDateTime,
});
export type ClaimLinkResponse = z.infer<typeof ClaimLinkResponse>;

export const AcceptClaimRequest = z.object({ token: z.string().min(16).max(200) });
export type AcceptClaimRequest = z.infer<typeof AcceptClaimRequest>;
