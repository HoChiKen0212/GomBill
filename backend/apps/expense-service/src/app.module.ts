import { Module } from '@nestjs/common';
import { PlatformModule } from '@gombill/platform';
import { ExpensesController } from './api/expenses.controller.js';
import { ExpenseService } from './application/expense.service.js';
import { GroupReplicaHandlers } from './events/group-replica.handlers.js';
import { ExpenseRepository } from './infrastructure/expense.repository.js';

export const SERVICE = { serviceName: 'expense', defaultPort: 3003 } as const;

@Module({
  imports: [PlatformModule.forService(SERVICE)],
  controllers: [ExpensesController],
  providers: [ExpenseService, ExpenseRepository, GroupReplicaHandlers],
})
export class AppModule {}
