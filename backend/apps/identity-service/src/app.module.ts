import { Module } from '@nestjs/common';
import { PlatformModule } from '@gombill/platform';
import { MeController } from './api/me.controller.js';
import { BanksService } from './application/banks.service.js';
import { ProfileService } from './application/profile.service.js';
import { BankRepository } from './infrastructure/bank.repository.js';
import { UserRepository } from './infrastructure/user.repository.js';

export const SERVICE = { serviceName: 'identity', defaultPort: 3001 } as const;

/** identity-service không nhận sự kiện nào (BE-02 mục 2.3) nên không có thư mục events/ handler. */
@Module({
  imports: [PlatformModule.forService(SERVICE)],
  controllers: [MeController],
  providers: [ProfileService, BanksService, UserRepository, BankRepository],
})
export class AppModule {}
