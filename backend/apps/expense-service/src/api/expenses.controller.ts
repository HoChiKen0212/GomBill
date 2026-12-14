import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query, Res, UseGuards } from '@nestjs/common';
import {
  CreateExpenseRequest,
  PaginationQuery,
  PreviewExpenseRequest,
  UpdateExpenseRequest,
  UploadUrlRequest,
  type DownloadUrlResponse,
  type Expense,
  type PreviewExpenseResponse,
  type ReceiptUploadUrlResponse,
} from '@gombill/contracts';
import { CurrentUser, FirebaseAuthGuard, IdempotencyKey, IfMatch, ZodPipe, type AuthUser } from '@gombill/platform';
import type { Response } from 'express';
import { ExpenseService } from '../application/expense.service.js';

/** Các route khớp ROUTES trong @gombill/contracts (service: expense). */
@Controller('v1/groups/:groupId')
@UseGuards(FirebaseAuthGuard)
export class ExpensesController {
  constructor(private readonly expenses: ExpenseService) {}

  @Post('receipts\\:upload-url')
  @HttpCode(200)
  uploadUrl(
    @CurrentUser() user: AuthUser,
    @Param('groupId') groupId: string,
    @Body(new ZodPipe(UploadUrlRequest)) body: UploadUrlRequest,
  ): Promise<ReceiptUploadUrlResponse> {
    return this.expenses.receiptUploadUrl(user, groupId, body);
  }

  @Get('receipts/:receiptId\\:download-url')
  downloadUrl(
    @CurrentUser() user: AuthUser,
    @Param('groupId') groupId: string,
    @Param('receiptId') receiptId: string,
  ): Promise<DownloadUrlResponse> {
    return this.expenses.receiptDownloadUrl(user, groupId, receiptId);
  }

  @Post('expenses\\:preview')
  @HttpCode(200)
  preview(
    @CurrentUser() user: AuthUser,
    @Param('groupId') groupId: string,
    @Body(new ZodPipe(PreviewExpenseRequest)) body: PreviewExpenseRequest,
  ): Promise<PreviewExpenseResponse> {
    return this.expenses.preview(user, groupId, body);
  }

  @Post('expenses')
  async create(
    @CurrentUser() user: AuthUser,
    @Param('groupId') groupId: string,
    @Body(new ZodPipe(CreateExpenseRequest)) body: CreateExpenseRequest,
    @IdempotencyKey() key: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<Expense> {
    const r = await this.expenses.create(user, groupId, body, key);
    res.status(r.status);
    return r.body;
  }

  @Put('expenses/:expenseId')
  update(
    @CurrentUser() user: AuthUser,
    @Param('groupId') groupId: string,
    @Param('expenseId') expenseId: string,
    @Body(new ZodPipe(UpdateExpenseRequest)) body: UpdateExpenseRequest,
    @IfMatch() version: number,
  ): Promise<Expense> {
    return this.expenses.update(user, groupId, expenseId, body, version);
  }

  @Delete('expenses/:expenseId')
  @HttpCode(204)
  remove(
    @CurrentUser() user: AuthUser,
    @Param('groupId') groupId: string,
    @Param('expenseId') expenseId: string,
    @IfMatch() version: number,
  ): Promise<void> {
    return this.expenses.remove(user, groupId, expenseId, version);
  }

  @Get('expenses/:expenseId/history')
  history(
    @CurrentUser() user: AuthUser,
    @Param('groupId') groupId: string,
    @Param('expenseId') expenseId: string,
    @Query(new ZodPipe(PaginationQuery)) page: PaginationQuery,
  ) {
    return this.expenses.history(user, groupId, expenseId, page);
  }
}
