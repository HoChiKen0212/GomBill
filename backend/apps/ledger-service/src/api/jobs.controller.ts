import { Controller, HttpCode, Post, Query, UseGuards } from '@nestjs/common';
import { InternalAuthGuard } from '@gombill/platform';
import { ReconcileService } from '../application/reconcile.service.js';

/** Endpoint nội bộ cho Cloud Scheduler (OIDC) — BE-02 mục 1. */
@Controller('internal/jobs')
@UseGuards(InternalAuthGuard)
export class JobsController {
  constructor(private readonly reconcile: ReconcileService) {}

  @Post('reconcile')
  @HttpCode(200)
  run(@Query('fix') fix?: string) {
    return this.reconcile.run(fix === 'true');
  }
}
