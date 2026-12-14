import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Res, UseGuards } from '@nestjs/common';
import {
  AcceptClaimRequest,
  AddGuestRequest,
  CreateGroupRequest,
  JoinGroupRequest,
  UpdateGroupRequest,
  UpdateMemberRequest,
  type ClaimLinkResponse,
  type Group,
  type InviteCodeResponse,
} from '@gombill/contracts';
import {
  CurrentUser,
  FirebaseAuthGuard,
  IdempotencyKey,
  IfMatch,
  ZodPipe,
  type AuthUser,
} from '@gombill/platform';
import type { Response } from 'express';
import { GroupService } from '../application/group.service.js';

/** Các route khớp ROUTES trong @gombill/contracts (service: group). */
@Controller('v1')
@UseGuards(FirebaseAuthGuard)
export class GroupsController {
  constructor(private readonly groups: GroupService) {}

  @Post('groups')
  async create(
    @CurrentUser() user: AuthUser,
    @Body(new ZodPipe(CreateGroupRequest)) body: CreateGroupRequest,
    @IdempotencyKey() key: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<Group> {
    const r = await this.groups.create(user, body, key);
    res.status(r.status);
    return r.body;
  }

  @Post('groups\\:join')
  @HttpCode(200)
  join(@CurrentUser() user: AuthUser, @Body(new ZodPipe(JoinGroupRequest)) body: JoinGroupRequest): Promise<Group> {
    return this.groups.join(user, body.inviteCode);
  }

  @Get('groups/:groupId')
  get(@CurrentUser() user: AuthUser, @Param('groupId') groupId: string): Promise<Group> {
    return this.groups.get(user, groupId);
  }

  @Patch('groups/:groupId')
  rename(
    @CurrentUser() user: AuthUser,
    @Param('groupId') groupId: string,
    @Body(new ZodPipe(UpdateGroupRequest)) body: UpdateGroupRequest,
    @IfMatch() version: number,
  ): Promise<Group> {
    return this.groups.rename(user, groupId, body.name, version);
  }

  @Post('groups/:groupId\\:archive')
  @HttpCode(200)
  archive(@CurrentUser() user: AuthUser, @Param('groupId') groupId: string): Promise<Group> {
    return this.groups.archive(user, groupId);
  }

  @Post('groups/:groupId\\:leave')
  @HttpCode(204)
  leave(@CurrentUser() user: AuthUser, @Param('groupId') groupId: string): Promise<void> {
    return this.groups.removeMember(user, groupId, 'self');
  }

  @Post('groups/:groupId/invite-code\\:rotate')
  @HttpCode(200)
  rotate(@CurrentUser() user: AuthUser, @Param('groupId') groupId: string): Promise<InviteCodeResponse> {
    return this.groups.rotateInviteCode(user, groupId);
  }

  @Post('groups/:groupId/guests')
  async addGuest(
    @CurrentUser() user: AuthUser,
    @Param('groupId') groupId: string,
    @Body(new ZodPipe(AddGuestRequest)) body: AddGuestRequest,
    @IdempotencyKey() key: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<Group> {
    const r = await this.groups.addGuest(user, groupId, body, key);
    res.status(r.status);
    return r.body;
  }

  @Patch('groups/:groupId/members/:memberId')
  updateMember(
    @CurrentUser() user: AuthUser,
    @Param('groupId') groupId: string,
    @Param('memberId') memberId: string,
    @Body(new ZodPipe(UpdateMemberRequest)) body: UpdateMemberRequest,
    @IfMatch() version: number,
  ): Promise<Group> {
    return this.groups.updateMember(user, groupId, memberId, body, version);
  }

  @Delete('groups/:groupId/members/:memberId')
  @HttpCode(204)
  removeMember(
    @CurrentUser() user: AuthUser,
    @Param('groupId') groupId: string,
    @Param('memberId') memberId: string,
  ): Promise<void> {
    return this.groups.removeMember(user, groupId, memberId);
  }

  @Post('groups/:groupId/members/:memberId/claim-links')
  @HttpCode(201)
  createClaimLink(
    @CurrentUser() user: AuthUser,
    @Param('groupId') groupId: string,
    @Param('memberId') memberId: string,
  ): Promise<ClaimLinkResponse> {
    return this.groups.createClaimLink(user, groupId, memberId);
  }

  @Post('guest-claims\\:accept')
  @HttpCode(200)
  acceptClaim(@CurrentUser() user: AuthUser, @Body(new ZodPipe(AcceptClaimRequest)) body: AcceptClaimRequest): Promise<Group> {
    return this.groups.acceptClaim(user, body.token);
  }
}
