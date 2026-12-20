import { Body, Controller, Delete, Get, HttpCode, Patch, Post, Put, UseGuards } from '@nestjs/common';
import {
  BootstrapMeRequest,
  PaymentAccountInput,
  UpdateMeRequest,
  UploadUrlRequest,
  type AvatarUploadUrlResponse,
  type BankList,
  type DownloadUrlResponse,
  type Me,
  type PaymentAccount,
} from '@gombill/contracts';
import { CurrentUser, FirebaseAuthGuard, ZodPipe, type AuthUser } from '@gombill/platform';
import { BanksService } from '../application/banks.service.js';
import { ProfileService } from '../application/profile.service.js';

/** Các route khớp ROUTES trong @gombill/contracts (service: identity). */
@Controller('v1')
@UseGuards(FirebaseAuthGuard)
export class MeController {
  constructor(
    private readonly profile: ProfileService,
    private readonly banks: BanksService,
  ) {}

  @Post('me\\:bootstrap')
  @HttpCode(200)
  bootstrap(@CurrentUser() user: AuthUser, @Body(new ZodPipe(BootstrapMeRequest)) body: BootstrapMeRequest): Promise<Me> {
    return this.profile.bootstrap(user, body);
  }

  @Get('me')
  getMe(@CurrentUser() user: AuthUser): Promise<Me> {
    return this.profile.getMe(user.uid);
  }

  @Patch('me')
  updateMe(@CurrentUser() user: AuthUser, @Body(new ZodPipe(UpdateMeRequest)) body: UpdateMeRequest): Promise<Me> {
    return this.profile.updateMe(user.uid, body);
  }

  @Delete('me')
  @HttpCode(204)
  deleteMe(@CurrentUser() user: AuthUser): Promise<void> {
    return this.profile.deleteMe(user.uid);
  }

  @Put('me/payment-account')
  putPaymentAccount(
    @CurrentUser() user: AuthUser,
    @Body(new ZodPipe(PaymentAccountInput)) body: PaymentAccountInput,
  ): Promise<PaymentAccount> {
    return this.profile.putPaymentAccount(user.uid, body);
  }

  @Delete('me/payment-account')
  @HttpCode(204)
  deletePaymentAccount(@CurrentUser() user: AuthUser): Promise<void> {
    return this.profile.deletePaymentAccount(user.uid);
  }

  @Post('me/avatar\\:upload-url')
  @HttpCode(200)
  avatarUploadUrl(
    @CurrentUser() user: AuthUser,
    @Body(new ZodPipe(UploadUrlRequest)) body: UploadUrlRequest,
  ): Promise<AvatarUploadUrlResponse> {
    return this.profile.avatarUploadUrl(user.uid, body);
  }

  @Get('me/avatar\\:download-url')
  avatarDownloadUrl(@CurrentUser() user: AuthUser): Promise<DownloadUrlResponse> {
    return this.profile.avatarDownloadUrl(user.uid);
  }

  @Get('banks')
  listBanks(): Promise<BankList> {
    return this.banks.list();
  }
}
