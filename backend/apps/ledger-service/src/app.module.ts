import { Module } from '@nestjs/common';
import { PlatformModule, SERVICE_CONFIG, type ServiceConfig } from '@gombill/platform';
import { JobsController } from './api/jobs.controller.js';
import { LedgerController } from './api/ledger.controller.js';
import { BalanceWriter } from './application/balance-writer.js';
import { BalancesService } from './application/balances.service.js';
import { ReconcileService } from './application/reconcile.service.js';
import { SettlementService } from './application/settlement.service.js';
import { PAYMENT_TOKEN_SECRET, paymentTokenSecret } from './application/tokens.js';
import { LedgerEventHandlers } from './events/ledger-event.handlers.js';
import { LedgerRepository } from './infrastructure/ledger.repository.js';

export const SERVICE = { serviceName: 'ledger', defaultPort: 3004 } as const;

@Module({
  imports: [PlatformModule.forService(SERVICE)],
  controllers: [LedgerController, JobsController],
  providers: [
    LedgerRepository,
    BalanceWriter,
    BalancesService,
    SettlementService,
    ReconcileService,
    LedgerEventHandlers,
    { provide: PAYMENT_TOKEN_SECRET, inject: [SERVICE_CONFIG], useFactory: (c: ServiceConfig) => paymentTokenSecret(c) },
  ],
})
export class AppModule {}
