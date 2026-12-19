import { Body, Controller, Get, HttpCode, Param, Post, Query, Res, UseGuards } from '@nestjs/common';
import {
  CreateSettlementRequest,
  PaginationQuery,
  PaymentQrQuery,
  RecordSettlementRequest,
  RejectSettlementRequest,
  UploadUrlRequest,
  type BalancesResponse,
  type DownloadUrlResponse,
  type MeSummary,
  type PaymentQrResponse,
  type ProofUploadUrlResponse,
  type Settlement,
} from '@gombill/contracts';
import { CurrentUser, FirebaseAuthGuard, IdempotencyKey, ZodPipe, type AuthUser } from '@gombill/platform';
import type { Response } from 'express';
import { BalancesService } from '../application/balances.service.js';
import { SettlementService } from '../application/settlement.service.js';

/** Các route khớp ROUTES trong @gombill/contracts (service: ledger). */
@Controller('v1')
@UseGuards(FirebaseAuthGuard)
export class LedgerController {
  constructor(
    private readonly balances: BalancesService,
    private readonly settlements: SettlementService,
  ) {}

  @Get('me/summary')
  summary(@CurrentUser() user: AuthUser): Promise<MeSummary> {
    return this.balances.summary(user);
  }

  @Get('groups/:groupId/balances')
  getBalances(@CurrentUser() user: AuthUser, @Param('groupId') groupId: string): Promise<BalancesResponse> {
    return this.balances.get(user, groupId);
  }

  @Get('groups/:groupId/payment-qr')
  paymentQr(
    @CurrentUser() user: AuthUser,
    @Param('groupId') groupId: string,
    @Query(new ZodPipe(PaymentQrQuery)) query: PaymentQrQuery,
  ): Promise<PaymentQrResponse> {
    return this.settlements.paymentQr(user, groupId, query);
  }

  @Post('groups/:groupId/settlements')
  async create(
    @CurrentUser() user: AuthUser,
    @Param('groupId') groupId: string,
    @Body(new ZodPipe(CreateSettlementRequest)) body: CreateSettlementRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<Settlement> {
    const r = await this.settlements.create(user, groupId, body);
    res.status(r.status);
    return r.body;
  }

  @Post('groups/:groupId/settlements\\:record')
  async record(
    @CurrentUser() user: AuthUser,
    @Param('groupId') groupId: string,
    @Body(new ZodPipe(RecordSettlementRequest)) body: RecordSettlementRequest,
    @IdempotencyKey() key: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<Settlement> {
    const r = await this.settlements.record(user, groupId, body, key);
    res.status(r.status);
    return r.body;
  }

  @Post('groups/:groupId/settlement-proofs\\:upload-url')
  @HttpCode(200)
  proofUploadUrl(
    @CurrentUser() user: AuthUser,
    @Param('groupId') groupId: string,
    @Body(new ZodPipe(UploadUrlRequest)) body: UploadUrlRequest,
  ): Promise<ProofUploadUrlResponse> {
    return this.settlements.proofUploadUrl(user, groupId, body);
  }

  @Get('groups/:groupId/settlements/:settlementId/proof\\:download-url')
  proofDownloadUrl(
    @CurrentUser() user: AuthUser,
    @Param('groupId') groupId: string,
    @Param('settlementId') settlementId: string,
  ): Promise<DownloadUrlResponse> {
    return this.settlements.proofDownloadUrl(user, groupId, settlementId);
  }

  @Get('groups/:groupId/settlements')
  list(
    @CurrentUser() user: AuthUser,
    @Param('groupId') groupId: string,
    @Query(new ZodPipe(PaginationQuery)) page: PaginationQuery,
  ) {
    return this.settlements.list(user, groupId, page);
  }

  @Post('groups/:groupId/settlements/:settlementId\\:confirm')
  @HttpCode(200)
  confirm(
    @CurrentUser() user: AuthUser,
    @Param('groupId') groupId: string,
    @Param('settlementId') settlementId: string,
  ): Promise<Settlement> {
    return this.settlements.confirm(user, groupId, settlementId);
  }

  @Post('groups/:groupId/settlements/:settlementId\\:reject')
  @HttpCode(200)
  reject(
    @CurrentUser() user: AuthUser,
    @Param('groupId') groupId: string,
    @Param('settlementId') settlementId: string,
    @Body(new ZodPipe(RejectSettlementRequest)) body: RejectSettlementRequest,
  ): Promise<Settlement> {
    return this.settlements.reject(user, groupId, settlementId, body.reason);
  }

  @Post('groups/:groupId/settlements/:settlementId\\:cancel')
  @HttpCode(200)
  cancel(
    @CurrentUser() user: AuthUser,
    @Param('groupId') groupId: string,
    @Param('settlementId') settlementId: string,
  ): Promise<Settlement> {
    return this.settlements.cancel(user, groupId, settlementId);
  }
}
