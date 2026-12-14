import { Module } from '@nestjs/common';
import { PlatformModule } from '@gombill/platform';
import { GroupsController } from './api/groups.controller.js';
import { GroupService } from './application/group.service.js';
import { GroupEventHandlers } from './events/group-event.handlers.js';
import { GroupRepository } from './infrastructure/group.repository.js';

export const SERVICE = { serviceName: 'group', defaultPort: 3002 } as const;

@Module({
  imports: [PlatformModule.forService(SERVICE)],
  controllers: [GroupsController],
  providers: [GroupService, GroupRepository, GroupEventHandlers],
})
export class AppModule {}
